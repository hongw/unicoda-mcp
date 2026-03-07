import path from 'node:path';
import fs from 'node:fs';

/**
 * Canonicalize a filesystem path so the same directory always produces the
 * same string (and therefore the same workspaceId).
 *
 * Steps:
 *  1. Resolve to an absolute path
 *  2. Resolve symlinks (if the path exists on disk)
 *  3. Convert to forward slashes (POSIX style)
 *  4. Lower-case on Windows (case-insensitive FS)
 *  5. Strip trailing slashes
 */
export function canonicalizePath(inputPath: string): string {
  // 1. Absolute
  let normalized = path.resolve(inputPath);

  // 2. Resolve symlinks
  try {
    normalized = fs.realpathSync(normalized);
  } catch {
    // Path may not exist yet — that's OK, just skip realpath.
  }

  // 3. Forward slashes
  normalized = normalized.replace(/\\/g, '/');

  // 4. Lowercase on Windows
  if (process.platform === 'win32') {
    normalized = normalized.toLowerCase();
  }

  // 5. Strip trailing slash(es) — but keep root "/"
  normalized = normalized.replace(/\/+$/, '') || '/';

  return normalized;
}

/**
 * Determine whether a `workspace` parameter value looks like a directory path
 * (as opposed to a workspaceId).
 *
 * Heuristic: contains `/` or `\`, starts with a drive letter (e.g. `C:`),
 * or starts with `~`.
 */
export function isDirectoryPath(value: string): boolean {
  if (value.includes('/') || value.includes('\\')) return true;
  if (/^[a-zA-Z]:/.test(value)) return true;
  if (value.startsWith('~')) return true;
  return false;
}
