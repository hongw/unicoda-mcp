import type { Message, Model, SendResult, WorkspaceStatus } from '../types.js';

// ---------------------------------------------------------------------------
// Provider-level interfaces
// ---------------------------------------------------------------------------

export interface IWorkspace {
  workspaceId: string;
  directory: string;
  provider: string;
  status: WorkspaceStatus;
}

export interface ISession {
  sessionId: string;
  workspaceId: string;
  createdAt?: Date;
  modifiedTime?: Date;
  summary?: string;
}

export interface SendOptions {
  prompt: string;
  attachments?: Array<{
    type: 'file' | 'directory' | 'selection';
    path: string;
    displayName?: string;
  }>;
  timeout?: number;
}

export interface SessionOptions {
  model?: string;
  sessionId?: string;
}

// ---------------------------------------------------------------------------
// IProvider — the contract every backend must implement
// ---------------------------------------------------------------------------

export interface IProvider {
  readonly name: string;

  // Workspace management
  startWorkspace(directory: string, workspaceId: string): Promise<IWorkspace>;
  stopWorkspace(workspaceId: string): Promise<void>;
  listWorkspaces(): IWorkspace[];

  // Session management
  createSession(workspaceId: string, options?: SessionOptions): Promise<ISession>;
  listSessions(workspaceId: string): Promise<ISession[]>;
  deleteSession(workspaceId: string, sessionId: string): Promise<void>;
  getSessionHistory(workspaceId: string, sessionId: string): Promise<Message[]>;

  // Chat (all return the unified SendResult)
  send(workspaceId: string, sessionId: string, options: SendOptions): Promise<SendResult>;
  sendAndWait(
    workspaceId: string,
    sessionId: string,
    options: SendOptions,
  ): Promise<SendResult>;
  poll(
    workspaceId: string,
    sessionId: string,
    requestId: string,
  ): Promise<SendResult>;
  abort(
    workspaceId: string,
    sessionId: string,
    requestId: string,
  ): Promise<SendResult>;

  // Utility
  listModels(): Promise<Model[]>;
}
