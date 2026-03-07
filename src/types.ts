import { z } from 'zod';

// ---------------------------------------------------------------------------
// Request Status
// ---------------------------------------------------------------------------

export const RequestStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'error',
  'aborted',
  'timeout',
]);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

// ---------------------------------------------------------------------------
// Workspace Status
// ---------------------------------------------------------------------------

export const WorkspaceStatusSchema = z.enum(['starting', 'running', 'stopped', 'error']);
export type WorkspaceStatus = z.infer<typeof WorkspaceStatusSchema>;

// ---------------------------------------------------------------------------
// Message
// ---------------------------------------------------------------------------

export const MessageSchema = z.object({
  type: z.enum(['user', 'assistant', 'tool_call', 'tool_result', 'system', 'error']),
  content: z.string(),
  timestamp: z.string(), // ISO8601
  metadata: z
    .record(z.string(), z.unknown())
    .optional(),
});
export type Message = z.infer<typeof MessageSchema>;

// ---------------------------------------------------------------------------
// Attachment
// ---------------------------------------------------------------------------

export const AttachmentSchema = z.object({
  type: z.enum(['file', 'directory', 'selection']),
  path: z.string(),
  displayName: z.string().optional(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

// ---------------------------------------------------------------------------
// SendResult — unified return from send / sendAndWait / poll
// ---------------------------------------------------------------------------

export interface SendResult {
  requestId: string;
  status: RequestStatus;
  messages: Message[];
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

export interface Model {
  id: string;
  provider: string;
  name?: string;
}

// ---------------------------------------------------------------------------
// Workspace info (returned to MCP callers)
// ---------------------------------------------------------------------------

export interface WorkspaceInfo {
  workspaceId: string;
  directory: string;
  provider: string;
  status: WorkspaceStatus;
}

// ---------------------------------------------------------------------------
// Session info (returned to MCP callers)
// ---------------------------------------------------------------------------

export interface SessionInfo {
  sessionId: string;
  workspaceId: string;
  createdAt?: string;
  modifiedTime?: string;
  summary?: string;
}

// ---------------------------------------------------------------------------
// Internal: WorkspaceState
// ---------------------------------------------------------------------------

export interface WorkspaceState {
  workspaceId: string;
  directory: string; // canonicalized
  originalDirectory: string; // as provided by user
  providerName: string;
  status: WorkspaceStatus;
  createdAt: Date;
  lastAccessedAt: Date;
}

// ---------------------------------------------------------------------------
// Internal: RequestState
// ---------------------------------------------------------------------------

export interface RequestState {
  requestId: string;
  messageId?: string; // SDK-returned messageId
  sessionId: string;
  workspaceId: string;
  status: RequestStatus;
  messages: Message[];
  createdAt: Date;
  completedAt?: Date;
}

// ---------------------------------------------------------------------------
// Server Config
// ---------------------------------------------------------------------------

export interface ServerConfig {
  provider: string;
  autoStartWorkspace: boolean;
  maxWorkspaces: number;
  maxSessionsPerWorkspace: number;
  workspaceTTL: number; // ms
  sessionTTL: number; // ms
  requestTTL: number; // ms
  portRangeStart: number;
}

export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  provider: 'copilot',
  autoStartWorkspace: true,
  maxWorkspaces: 10,
  maxSessionsPerWorkspace: 5,
  workspaceTTL: 30 * 60 * 1000, // 30 minutes
  sessionTTL: 60 * 60 * 1000, // 1 hour
  requestTTL: 5 * 60 * 1000, // 5 minutes
  portRangeStart: 40000,
};

// ---------------------------------------------------------------------------
// Provider display names
// ---------------------------------------------------------------------------

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  copilot: 'GitHub Copilot',
  codex: 'OpenAI Codex',
  'claude-code': 'Claude Code',
};

export function getProviderDisplayName(provider: string): string {
  return PROVIDER_DISPLAY_NAMES[provider] ?? provider;
}

// ---------------------------------------------------------------------------
// Error codes
// ---------------------------------------------------------------------------

export const ErrorCodes = {
  WORKSPACE_NOT_FOUND: 'WORKSPACE_NOT_FOUND',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  REQUEST_NOT_FOUND: 'REQUEST_NOT_FOUND',
  DIRECTORY_NOT_FOUND: 'DIRECTORY_NOT_FOUND',
  DIRECTORY_NOT_ABSOLUTE: 'DIRECTORY_NOT_ABSOLUTE',
  PROVIDER_NOT_AVAILABLE: 'PROVIDER_NOT_AVAILABLE',
  PROVIDER_NOT_SUPPORTED: 'PROVIDER_NOT_SUPPORTED',
  CLI_START_FAILED: 'CLI_START_FAILED',
  CLI_CONNECTION_LOST: 'CLI_CONNECTION_LOST',
  TIMEOUT: 'TIMEOUT',
  INVALID_PARAMETER: 'INVALID_PARAMETER',
  WORKSPACE_LIMIT_EXCEEDED: 'WORKSPACE_LIMIT_EXCEEDED',
  SESSION_LIMIT_EXCEEDED: 'SESSION_LIMIT_EXCEEDED',
  REQUEST_ALREADY_COMPLETED: 'REQUEST_ALREADY_COMPLETED',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

const RETRYABLE_CODES = new Set<ErrorCode>([
  ErrorCodes.CLI_START_FAILED,
  ErrorCodes.CLI_CONNECTION_LOST,
  ErrorCodes.TIMEOUT,
]);

export function isRetryable(code: ErrorCode): boolean {
  return RETRYABLE_CODES.has(code);
}
