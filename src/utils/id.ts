import crypto from 'node:crypto';
import { canonicalizePath } from './path.js';

/**
 * Generate a deterministic workspace ID from a directory path.
 * Same canonical path → same ID.
 */
export function generateWorkspaceId(directory: string): string {
  const canonical = canonicalizePath(directory);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 12);
  return `ws-${hash}`;
}

/**
 * Generate a unique request ID.
 */
export function generateRequestId(): string {
  return `req-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Generate a unique session ID.
 */
export function generateSessionId(): string {
  return `sess-${crypto.randomUUID().slice(0, 8)}`;
}
