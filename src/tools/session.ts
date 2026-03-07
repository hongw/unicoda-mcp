import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { toMcpErrorContent } from '../errors.js';
import type { StateManager } from '../state.js';

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

export function registerSessionTools(server: McpServer, state: StateManager, _providerDisplayName: string): void {
  // ----- session_create ----------------------------------------------------
  server.registerTool(
    'session_create',
    {
      title: 'Create Session',
      description:
        'Create a new conversation session in a workspace. ' +
        'A directory path or workspace ID can be used.',
      inputSchema: {
        workspace: z
          .string()
          .describe('Workspace ID or project directory path'),
        provider: z
          .string()
          .optional()
          .describe('Backend provider (only used when auto-starting a workspace)'),
        model: z
          .string()
          .optional()
          .describe('Model name (e.g. claude-opus-4, gpt-4o)'),
        sessionId: z
          .string()
          .optional()
          .describe('Custom session ID (auto-generated if omitted)'),
      },
    },
    async ({ workspace, provider, model, sessionId }) => {
      try {
        const {
          workspace: ws,
          provider: prov,
          autoStarted,
        } = await state.ensureWorkspace(workspace, provider);

        const session = await prov.createSession(ws.workspaceId, {
          model,
          sessionId,
        });

        return jsonContent({
          sessionId: session.sessionId,
          workspaceId: ws.workspaceId,
          workspacePath: ws.directory,
          autoStarted,
        });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- session_list ------------------------------------------------------
  server.registerTool(
    'session_list',
    {
      title: 'List Sessions',
      description: 'List all sessions in a workspace.',
      inputSchema: {
        workspace: z
          .string()
          .describe('Workspace ID or project directory path'),
      },
    },
    async ({ workspace }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        const sessions = await provider.listSessions(ws.workspaceId);

        return jsonContent({
          sessions: sessions.map((s) => ({
            sessionId: s.sessionId,
            startTime: s.createdAt?.toISOString(),
            modifiedTime: s.modifiedTime?.toISOString(),
            summary: s.summary,
          })),
        });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- session_delete ----------------------------------------------------
  server.registerTool(
    'session_delete',
    {
      title: 'Delete Session',
      description: 'Delete a session from a workspace.',
      inputSchema: {
        workspace: z
          .string()
          .describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID to delete'),
      },
    },
    async ({ workspace, sessionId }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        await provider.deleteSession(ws.workspaceId, sessionId);
        return jsonContent({ success: true });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- session_history ---------------------------------------------------
  server.registerTool(
    'session_history',
    {
      title: 'Session History',
      description: 'Get the chat history for a session.',
      inputSchema: {
        workspace: z
          .string()
          .describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID'),
      },
    },
    async ({ workspace, sessionId }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        const messages = await provider.getSessionHistory(ws.workspaceId, sessionId);
        return jsonContent({ messages });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );
}
