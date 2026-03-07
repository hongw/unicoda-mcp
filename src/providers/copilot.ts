import { CopilotClient, CopilotSession, approveAll } from '@github/copilot-sdk';
import type { MessageOptions, SessionEvent } from '@github/copilot-sdk';
import {
  cliConnectionLost,
  cliStartFailed,
  requestAlreadyCompleted,
  requestNotFound,
  sessionNotFound,
  workspaceNotFound,
} from '../errors.js';
import type { Message, Model, RequestState, SendResult } from '../types.js';
import { generateRequestId } from '../utils/id.js';
import type { IProvider, ISession, IWorkspace, SendOptions, SessionOptions } from './base.js';
import { mapSessionEvent, mapSessionEvents } from './copilot-event-mapper.js';

// ---------------------------------------------------------------------------
// Internal state per workspace
// ---------------------------------------------------------------------------

interface CopilotWorkspaceState {
  workspaceId: string;
  directory: string;
  client: CopilotClient;
  sessions: Map<string, CopilotSession>;
  status: 'starting' | 'running' | 'stopped' | 'error';
}

// ---------------------------------------------------------------------------
// CopilotProvider
// ---------------------------------------------------------------------------

export class CopilotProvider implements IProvider {
  readonly name = 'copilot';

  private workspaces = new Map<string, CopilotWorkspaceState>();
  private requests = new Map<string, RequestState>();
  private nextPort: number;

  constructor(portRangeStart = 40000) {
    this.nextPort = portRangeStart;
  }

  // -----------------------------------------------------------------------
  // Workspace management
  // -----------------------------------------------------------------------

  async startWorkspace(directory: string, workspaceId: string): Promise<IWorkspace> {
    // If already running, return existing
    const existing = this.workspaces.get(workspaceId);
    if (existing && existing.status === 'running') {
      return this.toIWorkspace(existing);
    }

    const port = this.nextPort++;
    const client = new CopilotClient({
      cwd: directory,
      port,
      autoStart: true,
      autoRestart: true,
      logLevel: 'warning',
    });

    const state: CopilotWorkspaceState = {
      workspaceId,
      directory,
      client,
      sessions: new Map(),
      status: 'starting',
    };

    this.workspaces.set(workspaceId, state);

    try {
      await client.start();
      state.status = 'running';
    } catch (err) {
      state.status = 'error';
      this.workspaces.delete(workspaceId);
      throw cliStartFailed('copilot', err);
    }

    // Monitor connection loss
    client.on('session.deleted' as 'session.deleted', () => {
      // no-op; just keeping the subscription for lifecycle awareness
    });

    return this.toIWorkspace(state);
  }

  async stopWorkspace(workspaceId: string): Promise<void> {
    const state = this.workspaces.get(workspaceId);
    if (!state) throw workspaceNotFound(workspaceId);

    // Destroy all sessions first
    for (const [, session] of state.sessions) {
      try {
        await session.destroy();
      } catch {
        // best-effort
      }
    }

    try {
      await state.client.stop();
    } catch {
      await state.client.forceStop();
    }

    state.status = 'stopped';
    this.workspaces.delete(workspaceId);
  }

  listWorkspaces(): IWorkspace[] {
    return Array.from(this.workspaces.values()).map((s) => this.toIWorkspace(s));
  }

  // -----------------------------------------------------------------------
  // Session management
  // -----------------------------------------------------------------------

  async createSession(workspaceId: string, options?: SessionOptions): Promise<ISession> {
    const ws = this.getWorkspaceState(workspaceId);

    const session = await ws.client.createSession({
      sessionId: options?.sessionId,
      model: options?.model,
      onPermissionRequest: approveAll,
    });

    ws.sessions.set(session.sessionId, session);

    return {
      sessionId: session.sessionId,
      workspaceId,
      createdAt: new Date(),
      modifiedTime: new Date(),
    };
  }

  async listSessions(workspaceId: string): Promise<ISession[]> {
    const ws = this.getWorkspaceState(workspaceId);

    try {
      const list = await ws.client.listSessions();
      return list.map((meta) => ({
        sessionId: meta.sessionId,
        workspaceId,
        createdAt: meta.startTime ? new Date(meta.startTime) : undefined,
        modifiedTime: meta.modifiedTime ? new Date(meta.modifiedTime) : undefined,
        summary: meta.summary,
      }));
    } catch {
      // Fallback to locally tracked sessions
      return Array.from(ws.sessions.keys()).map((id) => ({
        sessionId: id,
        workspaceId,
      }));
    }
  }

  async deleteSession(workspaceId: string, sessionId: string): Promise<void> {
    const ws = this.getWorkspaceState(workspaceId);

    const session = ws.sessions.get(sessionId);
    if (session) {
      await session.destroy();
      ws.sessions.delete(sessionId);
    }

    try {
      await ws.client.deleteSession(sessionId);
    } catch {
      // may already be destroyed — ignore
    }
  }

  async getSessionHistory(workspaceId: string, sessionId: string): Promise<Message[]> {
    const session = this.getSession(workspaceId, sessionId);
    const events: SessionEvent[] = await session.getMessages();
    return mapSessionEvents(events);
  }

  // -----------------------------------------------------------------------
  // Chat
  // -----------------------------------------------------------------------

  async send(
    workspaceId: string,
    sessionId: string,
    options: SendOptions,
  ): Promise<SendResult> {
    const session = this.getSession(workspaceId, sessionId);

    const requestId = generateRequestId();
    const reqState: RequestState = {
      requestId,
      sessionId,
      workspaceId,
      status: 'queued',
      messages: [],
      createdAt: new Date(),
    };
    this.requests.set(requestId, reqState);

    // Attach event listeners to buffer incoming events
    const unsubscribe = session.on((event: SessionEvent) => {
      // Only process events while this request is active
      if (reqState.status !== 'queued' && reqState.status !== 'running') {
        return;
      }

      // Transition to running on first meaningful event
      if (reqState.status === 'queued') {
        reqState.status = 'running';
      }

      const msg = mapSessionEvent(event);
      if (msg) {
        reqState.messages.push(msg);
      }

      // Detect completion
      if (event.type === 'session.idle') {
        reqState.status = 'completed';
        reqState.completedAt = new Date();
        unsubscribe();
      } else if (event.type === 'session.error') {
        reqState.status = 'error';
        reqState.completedAt = new Date();
        unsubscribe();
      }
    });

    // Fire the send
    try {
      const messageId = await session.send({
        prompt: options.prompt,
        attachments: options.attachments as MessageOptions['attachments'],
      });
      reqState.messageId = messageId;
      if (reqState.status === 'queued') {
        reqState.status = 'running';
      }
    } catch (err) {
      reqState.status = 'error';
      reqState.completedAt = new Date();
      unsubscribe();
      reqState.messages.push({
        type: 'error',
        content: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    }

    return {
      requestId,
      status: reqState.status,
      messages: reqState.messages,
    };
  }

  async sendAndWait(
    workspaceId: string,
    sessionId: string,
    options: SendOptions,
  ): Promise<SendResult> {
    const session = this.getSession(workspaceId, sessionId);

    const requestId = generateRequestId();
    const reqState: RequestState = {
      requestId,
      sessionId,
      workspaceId,
      status: 'running',
      messages: [],
      createdAt: new Date(),
    };
    this.requests.set(requestId, reqState);

    // Collect events while waiting
    const unsubscribe = session.on((event: SessionEvent) => {
      const msg = mapSessionEvent(event);
      if (msg) {
        reqState.messages.push(msg);
      }
    });

    try {
      const result = await session.sendAndWait(
        {
          prompt: options.prompt,
          attachments: options.attachments as MessageOptions['attachments'],
        },
        options.timeout ?? 300_000,
      );

      reqState.status = 'completed';
      reqState.completedAt = new Date();

      // If the sendAndWait returned an assistant message event and we didn't capture it via the
      // event listener (race), append it manually.
      if (result) {
        const alreadyCaptured = reqState.messages.some(
          (m) => m.type === 'assistant' && m.metadata?.messageId === (result.data as { messageId?: string }).messageId,
        );
        if (!alreadyCaptured) {
          const mapped = mapSessionEvent(result);
          if (mapped) reqState.messages.push(mapped);
        }
      }
    } catch (err) {
      // Determine if it's a timeout or a genuine error
      const isTimeout =
        err instanceof Error &&
        (err.message.toLowerCase().includes('timeout') ||
          err.message.toLowerCase().includes('timed out'));

      reqState.status = isTimeout ? 'timeout' : 'error';
      reqState.completedAt = new Date();

      reqState.messages.push({
        type: 'error',
        content: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    } finally {
      unsubscribe();
    }

    return {
      requestId: reqState.requestId,
      status: reqState.status,
      messages: reqState.messages,
    };
  }

  async poll(
    workspaceId: string,
    _sessionId: string,
    requestId: string,
  ): Promise<SendResult> {
    // Verify workspace exists
    this.getWorkspaceState(workspaceId);

    const req = this.requests.get(requestId);
    if (!req) throw requestNotFound(requestId);

    return {
      requestId: req.requestId,
      status: req.status,
      messages: [...req.messages],
    };
  }

  async abort(
    workspaceId: string,
    sessionId: string,
    requestId: string,
  ): Promise<SendResult> {
    const session = this.getSession(workspaceId, sessionId);

    const req = this.requests.get(requestId);
    if (!req) throw requestNotFound(requestId);

    if (req.status === 'completed' || req.status === 'error' || req.status === 'timeout') {
      throw requestAlreadyCompleted(requestId);
    }

    await session.abort();

    req.status = 'aborted';
    req.completedAt = new Date();

    return {
      requestId: req.requestId,
      status: req.status,
      messages: [...req.messages],
    };
  }

  // -----------------------------------------------------------------------
  // Models
  // -----------------------------------------------------------------------

  async listModels(): Promise<Model[]> {
    // Try to get from the first running workspace
    for (const [, ws] of this.workspaces) {
      if (ws.status === 'running') {
        try {
          const models = await ws.client.listModels();
          return models.map((m) => ({
            id: m.id ?? (m as unknown as { modelId?: string }).modelId ?? 'unknown',
            provider: 'copilot',
            name: m.name ?? m.id,
          }));
        } catch {
          break; // fall through to hardcoded list
        }
      }
    }

    // Fallback: hardcoded known models
    return [
      { id: 'gpt-4o', provider: 'copilot', name: 'GPT-4o' },
      { id: 'gpt-4.1', provider: 'copilot', name: 'GPT-4.1' },
      { id: 'claude-sonnet-4', provider: 'copilot', name: 'Claude Sonnet 4' },
      { id: 'claude-opus-4', provider: 'copilot', name: 'Claude Opus 4' },
      { id: 'o3', provider: 'copilot', name: 'o3' },
      { id: 'o4-mini', provider: 'copilot', name: 'o4-mini' },
      { id: 'gemini-2.5-pro', provider: 'copilot', name: 'Gemini 2.5 Pro' },
    ];
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private getWorkspaceState(workspaceId: string): CopilotWorkspaceState {
    const ws = this.workspaces.get(workspaceId);
    if (!ws) throw workspaceNotFound(workspaceId);
    if (ws.status !== 'running') {
      throw cliConnectionLost('copilot', new Error(`Workspace ${workspaceId} is ${ws.status}`));
    }
    return ws;
  }

  private getSession(workspaceId: string, sessionId: string): CopilotSession {
    const ws = this.getWorkspaceState(workspaceId);
    const session = ws.sessions.get(sessionId);
    if (!session) throw sessionNotFound(sessionId, workspaceId);
    return session;
  }

  private toIWorkspace(state: CopilotWorkspaceState): IWorkspace {
    return {
      workspaceId: state.workspaceId,
      directory: state.directory,
      provider: 'copilot',
      status: state.status,
    };
  }
}
