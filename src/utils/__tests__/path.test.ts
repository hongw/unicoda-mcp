import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { canonicalizePath, isDirectoryPath } from '../path.js';

describe('canonicalizePath', () => {
  it('should resolve to an absolute path', () => {
    const result = canonicalizePath('.');
    expect(path.isAbsolute(result.replace(/\//g, path.sep))).toBe(true);
  });

  it('should strip trailing slashes', () => {
    const result = canonicalizePath('/tmp/test///');
    expect(result.endsWith('/')).toBe(false);
  });

  it('should use forward slashes', () => {
    const result = canonicalizePath('/tmp/test');
    expect(result).not.toContain('\\');
  });

  it('should produce the same result for equivalent paths', () => {
    const a = canonicalizePath('/tmp/test');
    const b = canonicalizePath('/tmp/test/');
    expect(a).toBe(b);
  });

  it('should lowercase on Windows', () => {
    if (process.platform === 'win32') {
      const a = canonicalizePath('C:\\Users\\Test');
      const b = canonicalizePath('c:\\users\\test');
      expect(a).toBe(b);
    }
  });

  it('should handle non-existent paths gracefully (no realpath)', () => {
    const result = canonicalizePath('/nonexistent/path/to/something');
    expect(result).toContain('nonexistent');
  });
});

describe('isDirectoryPath', () => {
  it('should return true for paths with forward slashes', () => {
    expect(isDirectoryPath('/home/user/project')).toBe(true);
  });

  it('should return true for paths with backslashes', () => {
    expect(isDirectoryPath('C:\\Users\\project')).toBe(true);
  });

  it('should return true for drive-letter paths', () => {
    expect(isDirectoryPath('D:')).toBe(true);
  });

  it('should return true for home-relative paths', () => {
    expect(isDirectoryPath('~/projects/foo')).toBe(true);
  });

  it('should return false for workspace IDs', () => {
    expect(isDirectoryPath('ws-a1b2c3d4e5f6')).toBe(false);
  });

  it('should return false for session IDs', () => {
    expect(isDirectoryPath('sess-xyz12345')).toBe(false);
  });
});
