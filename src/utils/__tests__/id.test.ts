import { describe, expect, it } from 'vitest';
import { generateRequestId, generateSessionId, generateWorkspaceId } from '../id.js';

describe('generateWorkspaceId', () => {
  it('should produce a deterministic ID for the same directory', () => {
    const a = generateWorkspaceId('/home/user/project');
    const b = generateWorkspaceId('/home/user/project');
    expect(a).toBe(b);
  });

  it('should start with "ws-"', () => {
    const id = generateWorkspaceId('/tmp/test');
    expect(id).toMatch(/^ws-[a-f0-9]{12}$/);
  });

  it('should produce different IDs for different directories', () => {
    const a = generateWorkspaceId('/home/user/project-a');
    const b = generateWorkspaceId('/home/user/project-b');
    expect(a).not.toBe(b);
  });

  it('should produce the same ID regardless of trailing slash', () => {
    const a = generateWorkspaceId('/home/user/project');
    const b = generateWorkspaceId('/home/user/project/');
    expect(a).toBe(b);
  });
});

describe('generateRequestId', () => {
  it('should start with "req-"', () => {
    const id = generateRequestId();
    expect(id).toMatch(/^req-[a-f0-9]{8}$/);
  });

  it('should produce unique IDs', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateRequestId()));
    expect(ids.size).toBe(100);
  });
});

describe('generateSessionId', () => {
  it('should start with "sess-"', () => {
    const id = generateSessionId();
    expect(id).toMatch(/^sess-[a-f0-9]{8}$/);
  });

  it('should produce unique IDs', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateSessionId()));
    expect(ids.size).toBe(100);
  });
});
