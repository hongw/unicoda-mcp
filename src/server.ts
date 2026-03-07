import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { StateManager } from './state.js';
import { registerChatTools } from './tools/chat.js';
import { registerModelTools } from './tools/models.js';
import { registerSessionTools } from './tools/session.js';
import { registerWorkspaceTools } from './tools/workspace.js';
import { getProviderDisplayName } from './types.js';
import type { ServerConfig } from './types.js';

/**
 * Create and configure the Unicoda MCP Server.
 * Registers all tools against the given state manager.
 */
export function createServer(state: StateManager, config: ServerConfig): McpServer {
  const providerDisplayName = getProviderDisplayName(config.provider);

  const server = new McpServer({
    name: 'unicoda',
    version: '1.0.0',
  });

  // Register all tool groups
  registerWorkspaceTools(server, state, providerDisplayName);
  registerSessionTools(server, state, providerDisplayName);
  registerChatTools(server, state, providerDisplayName);
  registerModelTools(server, state);

  return server;
}
