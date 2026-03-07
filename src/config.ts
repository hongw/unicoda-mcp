import type { ServerConfig } from './types.js';
import { DEFAULT_SERVER_CONFIG } from './types.js';

/**
 * Parse server configuration from CLI arguments and environment variables.
 * CLI args take precedence over env vars, which take precedence over defaults.
 */
export function parseConfig(argv: string[]): ServerConfig {
  const config = { ...DEFAULT_SERVER_CONFIG };

  // Parse CLI args
  const args = parseArgs(argv);

  // Provider
  config.provider =
    args['provider'] ?? env('UNICODA_PROVIDER') ?? config.provider;

  // Auto-start workspace
  const autoStart =
    args['auto-start-workspace'] ?? env('UNICODA_AUTO_START_WORKSPACE');
  if (autoStart !== undefined) {
    config.autoStartWorkspace = parseBool(autoStart, config.autoStartWorkspace);
  }

  // Max workspaces
  const maxWs = args['max-workspaces'] ?? env('UNICODA_MAX_WORKSPACES');
  if (maxWs !== undefined) {
    config.maxWorkspaces = parseInt(maxWs, 10) || config.maxWorkspaces;
  }

  // Workspace TTL
  const wsTtl = args['workspace-ttl'] ?? env('UNICODA_WORKSPACE_TTL');
  if (wsTtl !== undefined) {
    config.workspaceTTL = parseInt(wsTtl, 10) || config.workspaceTTL;
  }

  // Port range start
  const portStart = args['port-range-start'] ?? env('UNICODA_PORT_RANGE_START');
  if (portStart !== undefined) {
    config.portRangeStart = parseInt(portStart, 10) || config.portRangeStart;
  }

  return config;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function env(name: string): string | undefined {
  return process.env[name];
}

function parseBool(value: string, fallback: boolean): boolean {
  if (value === 'true' || value === '1' || value === 'yes') return true;
  if (value === 'false' || value === '0' || value === 'no') return false;
  return fallback;
}

/**
 * Minimal CLI arg parser. Supports `--key value` and `--key=value` forms.
 */
function parseArgs(argv: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;

    const eqIdx = arg.indexOf('=');
    if (eqIdx !== -1) {
      const key = arg.slice(2, eqIdx);
      result[key] = arg.slice(eqIdx + 1);
    } else {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        result[key] = next;
        i++; // skip the value
      } else {
        result[key] = 'true'; // flag-style
      }
    }
  }
  return result;
}
