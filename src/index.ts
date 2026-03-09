import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseConfig } from './config.js';
import { createServer } from './server.js';
import { StateManager } from './state.js';

async function main(): Promise<void> {
  const config = parseConfig(process.argv.slice(2));

  const state = new StateManager(config);
  const server = createServer(state, config);

  let shuttingDown = false;
  const shutdown = async (_reason: string) => {
    if (shuttingDown) return;
    shuttingDown = true;

    try {
      await state.shutdown();
    } finally {
      // Ensure process terminates when stdio owner disconnects or on signals.
      process.exit(0);
    }
  };

  // Graceful shutdown on OS signals
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  // Stdio lifecycle: parent process closed input/output stream.
  process.stdin.on('end', () => void shutdown('stdin-end'));
  process.stdin.on('close', () => void shutdown('stdin-close'));

  // Connect via stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Unicoda MCP Server failed to start:', err);
  process.exit(1);
});
