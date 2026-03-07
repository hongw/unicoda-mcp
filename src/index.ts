import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseConfig } from './config.js';
import { createServer } from './server.js';
import { StateManager } from './state.js';

async function main(): Promise<void> {
  const config = parseConfig(process.argv.slice(2));

  const state = new StateManager(config);
  const server = createServer(state, config);

  // Graceful shutdown
  const shutdown = async () => {
    await state.shutdown();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Connect via stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Unicoda MCP Server failed to start:', err);
  process.exit(1);
});
