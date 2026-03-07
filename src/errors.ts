import { type ErrorCode, ErrorCodes, isRetryable } from './types.js';

/**
 * Structured error class for all Unicoda errors.
 * Carries an error code, retryability flag, and optional context.
 */
export class UnicodaError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  readonly provider?: string;
  readonly requestId?: string;

  constructor(
    code: ErrorCode,
    message: string,
    opts?: {
      details?: Record<string, unknown>;
      provider?: string;
      requestId?: string;
      cause?: unknown;
    },
  ) {
    super(message, { cause: opts?.cause });
    this.name = 'UnicodaError';
    this.code = code;
    this.retryable = isRetryable(code);
    this.details = opts?.details;
    this.provider = opts?.provider;
    this.requestId = opts?.requestId;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
        provider: this.provider,
        requestId: this.requestId,
        retryable: this.retryable,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

export function workspaceNotFound(id: string): UnicodaError {
  return new UnicodaError(ErrorCodes.WORKSPACE_NOT_FOUND, `Workspace not found: ${id}`);
}

export function sessionNotFound(sessionId: string, workspaceId?: string): UnicodaError {
  const ctx = workspaceId ? ` in workspace ${workspaceId}` : '';
  return new UnicodaError(ErrorCodes.SESSION_NOT_FOUND, `Session not found: ${sessionId}${ctx}`);
}

export function requestNotFound(requestId: string): UnicodaError {
  return new UnicodaError(ErrorCodes.REQUEST_NOT_FOUND, `Request not found: ${requestId}`, {
    requestId,
  });
}

export function directoryNotFound(dir: string): UnicodaError {
  return new UnicodaError(ErrorCodes.DIRECTORY_NOT_FOUND, `Directory not found: ${dir}`, {
    details: { directory: dir },
  });
}

export function directoryNotAbsolute(dir: string): UnicodaError {
  return new UnicodaError(
    ErrorCodes.DIRECTORY_NOT_ABSOLUTE,
    `Directory path must be absolute: ${dir}`,
    { details: { directory: dir } },
  );
}

export function providerNotSupported(name: string): UnicodaError {
  return new UnicodaError(ErrorCodes.PROVIDER_NOT_SUPPORTED, `Provider not supported: ${name}`, {
    details: { provider: name },
  });
}

export function providerNotAvailable(name: string, reason?: string): UnicodaError {
  const msg = reason ? `Provider not available: ${name} — ${reason}` : `Provider not available: ${name}`;
  return new UnicodaError(ErrorCodes.PROVIDER_NOT_AVAILABLE, msg, {
    provider: name,
  });
}

export function cliStartFailed(provider: string, cause?: unknown): UnicodaError {
  return new UnicodaError(ErrorCodes.CLI_START_FAILED, `Failed to start ${provider} CLI`, {
    provider,
    cause,
  });
}

export function cliConnectionLost(provider: string, cause?: unknown): UnicodaError {
  return new UnicodaError(
    ErrorCodes.CLI_CONNECTION_LOST,
    `Connection to ${provider} CLI lost`,
    { provider, cause },
  );
}

export function timeout(requestId: string, ms: number): UnicodaError {
  return new UnicodaError(ErrorCodes.TIMEOUT, `Request ${requestId} timed out after ${ms}ms`, {
    requestId,
    details: { timeoutMs: ms },
  });
}

export function invalidParameter(param: string, message: string): UnicodaError {
  return new UnicodaError(
    ErrorCodes.INVALID_PARAMETER,
    `Invalid parameter '${param}': ${message}`,
    { details: { parameter: param } },
  );
}

export function workspaceLimitExceeded(max: number): UnicodaError {
  return new UnicodaError(
    ErrorCodes.WORKSPACE_LIMIT_EXCEEDED,
    `Maximum number of workspaces (${max}) exceeded`,
    { details: { maxWorkspaces: max } },
  );
}

export function sessionLimitExceeded(max: number, workspaceId: string): UnicodaError {
  return new UnicodaError(
    ErrorCodes.SESSION_LIMIT_EXCEEDED,
    `Maximum number of sessions (${max}) exceeded for workspace ${workspaceId}`,
    { details: { maxSessions: max, workspaceId } },
  );
}

export function requestAlreadyCompleted(requestId: string): UnicodaError {
  return new UnicodaError(
    ErrorCodes.REQUEST_ALREADY_COMPLETED,
    `Request ${requestId} has already completed and cannot be aborted`,
    { requestId },
  );
}

// ---------------------------------------------------------------------------
// MCP tool-response formatting
// ---------------------------------------------------------------------------

/**
 * Format a UnicodaError (or any Error) as MCP tool response content.
 */
export function toMcpErrorContent(err: unknown): { content: Array<{ type: 'text'; text: string }>; isError: true } {
  if (err instanceof UnicodaError) {
    return {
      content: [{ type: 'text', text: JSON.stringify(err.toJSON(), null, 2) }],
      isError: true,
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message, retryable: false } }, null, 2) }],
    isError: true,
  };
}
