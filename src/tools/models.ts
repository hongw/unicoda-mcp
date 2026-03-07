import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { toMcpErrorContent } from '../errors.js';
import type { StateManager } from '../state.js';

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

export function registerModelTools(server: McpServer, state: StateManager): void {
  server.registerTool(
    'models_list',
    {
      title: 'List Models',
      description: 'List available AI models.',
      inputSchema: {
        provider: z
          .string()
          .optional()
          .describe('Filter by provider name. If omitted, returns models from all providers.'),
      },
    },
    async ({ provider: providerName }) => {
      try {
        const provider = state.getProvider(providerName);
        const models = await provider.listModels();
        return jsonContent({ models });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );
}
