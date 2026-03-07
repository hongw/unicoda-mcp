import { describe, expect, it } from 'vitest';
import { parseConfig } from '../config.js';

describe('parseConfig', () => {
  it('should return defaults when no args/env', () => {
    const config = parseConfig([]);
    expect(config.provider).toBe('copilot');
    expect(config.autoStartWorkspace).toBe(true);
    expect(config.maxWorkspaces).toBe(10);
    expect(config.workspaceTTL).toBe(1800000);
    expect(config.portRangeStart).toBe(40000);
  });

  it('should parse --provider flag', () => {
    const config = parseConfig(['--provider', 'codex']);
    expect(config.provider).toBe('codex');
  });

  it('should parse --provider=value form', () => {
    const config = parseConfig(['--provider=copilot']);
    expect(config.provider).toBe('copilot');
  });

  it('should parse --auto-start-workspace false', () => {
    const config = parseConfig(['--auto-start-workspace', 'false']);
    expect(config.autoStartWorkspace).toBe(false);
  });

  it('should parse --max-workspaces', () => {
    const config = parseConfig(['--max-workspaces', '20']);
    expect(config.maxWorkspaces).toBe(20);
  });

  it('should parse --workspace-ttl', () => {
    const config = parseConfig(['--workspace-ttl', '60000']);
    expect(config.workspaceTTL).toBe(60000);
  });

  it('should parse --port-range-start', () => {
    const config = parseConfig(['--port-range-start', '50000']);
    expect(config.portRangeStart).toBe(50000);
  });

  it('should handle multiple flags', () => {
    const config = parseConfig([
      '--provider', 'copilot',
      '--max-workspaces', '5',
      '--auto-start-workspace', 'false',
    ]);
    expect(config.provider).toBe('copilot');
    expect(config.maxWorkspaces).toBe(5);
    expect(config.autoStartWorkspace).toBe(false);
  });

  it('should read from environment variables', () => {
    const orig = process.env.UNICODA_PROVIDER;
    process.env.UNICODA_PROVIDER = 'codex';
    try {
      const config = parseConfig([]);
      expect(config.provider).toBe('codex');
    } finally {
      if (orig === undefined) {
        delete process.env.UNICODA_PROVIDER;
      } else {
        process.env.UNICODA_PROVIDER = orig;
      }
    }
  });

  it('should prefer CLI args over env vars', () => {
    const orig = process.env.UNICODA_PROVIDER;
    process.env.UNICODA_PROVIDER = 'codex';
    try {
      const config = parseConfig(['--provider', 'copilot']);
      expect(config.provider).toBe('copilot');
    } finally {
      if (orig === undefined) {
        delete process.env.UNICODA_PROVIDER;
      } else {
        process.env.UNICODA_PROVIDER = orig;
      }
    }
  });
});
