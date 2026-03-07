import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { toMcpErrorContent } from '../errors.js';
import type { StateManager } from '../state.js';

/** Return MCP text content wrapping a JSON payload. */
function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

export function registerWorkspaceTools(server: McpServer, state: StateManager, providerDisplayName: string): void {
  // ----- workspace_start ---------------------------------------------------
  server.registerTool(
    'workspace_start',
    {
      title: 'Start Workspace',
      description:
        `Start a ${providerDisplayName} workspace bound to a project directory.`,
      inputSchema: {
        directory: z.string().describe('Absolute path to the project directory'),
        provider: z
          .string()
          .optional()
          .describe('Backend provider (default: copilot). Options: copilot'),
      },
    },
    async ({ directory, provider }) => {
      try {
        const result = await state.startWorkspace(directory, provider);
        return jsonContent({
          workspaceId: result.workspace.workspaceId,
          directory: result.workspace.originalDirectory,
          provider: result.workspace.providerName,
          status: result.workspace.status,
        });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- workspace_stop ----------------------------------------------------
  server.registerTool(
    'workspace_stop',
    {
      title: 'Stop Workspace',
      description: 'Stop a running workspace and release its resources.',
      inputSchema: {
        workspace: z
          .string()
          .describe('Workspace ID (e.g. ws-a1b2c3d4e5f6) or project directory path'),
      },
    },
    async ({ workspace }) => {
      try {
        await state.stopWorkspace(workspace);
        return jsonContent({ success: true });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- workspace_list ----------------------------------------------------
  server.registerTool(
    'workspace_list',
    {
      title: 'List Workspaces',
      description: 'List all running workspaces.',
      inputSchema: {},
    },
    async () => {
      try {
        const workspaces = state.listWorkspaces();
        return jsonContent({
          workspaces: workspaces.map((ws) => ({
            workspaceId: ws.workspaceId,
            directory: ws.originalDirectory,
            provider: ws.providerName,
            status: ws.status,
          })),
        });
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );
}
