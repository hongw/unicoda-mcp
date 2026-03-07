import { describe, expect, it } from 'vitest';
import {
  UnicodaError,
  cliStartFailed,
  directoryNotAbsolute,
  directoryNotFound,
  invalidParameter,
  requestAlreadyCompleted,
  requestNotFound,
  sessionNotFound,
  toMcpErrorContent,
  workspaceLimitExceeded,
  workspaceNotFound,
} from '../errors.js';

describe('UnicodaError', () => {
  it('should set code and retryable correctly', () => {
    const err = workspaceNotFound('ws-abc');
    expect(err.code).toBe('WORKSPACE_NOT_FOUND');
    expect(err.retryable).toBe(false);
    expect(err.message).toContain('ws-abc');
  });

  it('should mark CLI_START_FAILED as retryable', () => {
    const err = cliStartFailed('copilot');
    expect(err.retryable).toBe(true);
  });

  it('should serialize to JSON correctly', () => {
    const err = workspaceNotFound('ws-123');
    const json = err.toJSON();
    expect(json.error.code).toBe('WORKSPACE_NOT_FOUND');
    expect(json.error.retryable).toBe(false);
    expect(json.error.message).toContain('ws-123');
  });
});

describe('error factories', () => {
  it('workspaceNotFound', () => {
    const err = workspaceNotFound('ws-abc');
    expect(err).toBeInstanceOf(UnicodaError);
    expect(err.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('sessionNotFound', () => {
    const err = sessionNotFound('sess-abc', 'ws-123');
    expect(err.code).toBe('SESSION_NOT_FOUND');
    expect(err.message).toContain('sess-abc');
    expect(err.message).toContain('ws-123');
  });

  it('requestNotFound', () => {
    const err = requestNotFound('req-abc');
    expect(err.code).toBe('REQUEST_NOT_FOUND');
  });

  it('directoryNotFound', () => {
    const err = directoryNotFound('/nope');
    expect(err.code).toBe('DIRECTORY_NOT_FOUND');
  });

  it('directoryNotAbsolute', () => {
    const err = directoryNotAbsolute('relative/path');
    expect(err.code).toBe('DIRECTORY_NOT_ABSOLUTE');
  });

  it('workspaceLimitExceeded', () => {
    const err = workspaceLimitExceeded(10);
    expect(err.code).toBe('WORKSPACE_LIMIT_EXCEEDED');
  });

  it('invalidParameter', () => {
    const err = invalidParameter('timeout', 'must be positive');
    expect(err.code).toBe('INVALID_PARAMETER');
    expect(err.message).toContain('timeout');
  });

  it('requestAlreadyCompleted', () => {
    const err = requestAlreadyCompleted('req-done');
    expect(err.code).toBe('REQUEST_ALREADY_COMPLETED');
  });
});

describe('toMcpErrorContent', () => {
  it('should format UnicodaError', () => {
    const err = workspaceNotFound('ws-abc');
    const result = toMcpErrorContent(err);
    expect(result.isError).toBe(true);
    expect(result.content).toHaveLength(1);
    expect(result.content[0].type).toBe('text');
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('should format generic Error', () => {
    const result = toMcpErrorContent(new Error('boom'));
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error.code).toBe('INTERNAL_ERROR');
    expect(parsed.error.message).toBe('boom');
  });

  it('should format string', () => {
    const result = toMcpErrorContent('oops');
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error.message).toBe('oops');
  });
});
