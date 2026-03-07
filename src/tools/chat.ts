import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { toMcpErrorContent } from '../errors.js';
import type { StateManager } from '../state.js';
import type { Message, RequestStatus, SendResult } from '../types.js';

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isActive(status: RequestStatus): boolean {
  return status === 'queued' || status === 'running';
}

type DetailLevel = 'status' | 'message' | 'brief' | 'full';

function truncate(str: string, maxLen: number): string {
  return str.length <= maxLen ? str : str.slice(0, maxLen) + '…';
}

function applyDetailLevel(
  result: SendResult,
  detail: DetailLevel,
): { requestId: string; status: RequestStatus; messages?: Message[] } {
  switch (detail) {
    case 'status':
      return { requestId: result.requestId, status: result.status };

    case 'message':
      return {
        requestId: result.requestId,
        status: result.status,
        messages: result.messages.filter((m) => m.type === 'assistant'),
      };

    case 'brief': {
      const messages: Message[] = [];
      for (const m of result.messages) {
        if (m.type === 'tool_result') continue;
        if (m.type === 'tool_call') {
          messages.push({
            ...m,
            content: truncate(m.content, 100),
            metadata: m.metadata
              ? { ...m.metadata, truncated: m.content.length > 100 }
              : undefined,
          });
        } else {
          messages.push(m);
        }
      }
      return { requestId: result.requestId, status: result.status, messages };
    }

    case 'full':
    default:
      return result;
  }
}

export function registerChatTools(server: McpServer, state: StateManager, providerDisplayName: string): void {
  // ----- send --------------------------------------------------------------
  server.registerTool(
    'send',
    {
      title: 'Send Message',
      description:
        `Send a message to ${providerDisplayName}. Returns immediately with a requestId ` +
        'that can be polled for status and results.',
      inputSchema: {
        workspace: z.string().describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID'),
        prompt: z.string().describe('Message content to send to the agent'),
        attachments: z
          .array(
            z.object({
              type: z.enum(['file', 'directory', 'selection']),
              path: z.string(),
              displayName: z.string().optional(),
            }),
          )
          .optional()
          .describe('File attachments'),
      },
    },
    async ({ workspace, sessionId, prompt, attachments }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        const result = await provider.send(ws.workspaceId, sessionId, {
          prompt,
          attachments,
        });
        return jsonContent(result);
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- send_and_wait -----------------------------------------------------
  server.registerTool(
    'send_and_wait',
    {
      title: 'Send and Wait',
      description:
        `Send a message to ${providerDisplayName} and wait for the complete response. ` +
        'Blocks until the agent finishes or timeout is reached.',
      inputSchema: {
        workspace: z.string().describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID'),
        prompt: z.string().describe('Message content to send to the agent'),
        timeout: z
          .number()
          .optional()
          .describe('Timeout in milliseconds (default: 300000 = 5 minutes)'),
        attachments: z
          .array(
            z.object({
              type: z.enum(['file', 'directory', 'selection']),
              path: z.string(),
              displayName: z.string().optional(),
            }),
          )
          .optional()
          .describe('File attachments'),
      },
    },
    async ({ workspace, sessionId, prompt, timeout, attachments }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        const result = await provider.sendAndWait(ws.workspaceId, sessionId, {
          prompt,
          attachments,
          timeout,
        });
        return jsonContent(result);
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- poll --------------------------------------------------------------
  server.registerTool(
    'poll',
    {
      title: 'Poll Request',
      description:
        'Check the status of a previously sent request. ' +
        'Returns accumulated messages and current status. ' +
        'Supports long-polling via the timeout parameter and flexible detail levels.',
      inputSchema: {
        workspace: z.string().describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID'),
        requestId: z.string().describe('Request ID returned by send'),
        timeout: z
          .number()
          .optional()
          .describe(
            'Long-poll timeout in milliseconds. If provided, waits up to this duration for the request to complete before returning current state.',
          ),
        detail: z
          .enum(['status', 'message', 'brief', 'full'])
          .optional()
          .describe(
            'Detail level for the response (default: "full"). ' +
            '"status" returns only requestId and status. ' +
            '"message" returns status + assistant text messages only. ' +
            '"brief" returns status + assistant messages + tool call summaries (truncated args, no results). ' +
            '"full" returns everything.',
          ),
      },
    },
    async ({ workspace, sessionId, requestId, timeout, detail }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);

        let result = await provider.poll(ws.workspaceId, sessionId, requestId);

        // Long-poll: wait for completion if timeout is specified and request is still active
        if (timeout != null && timeout > 0 && isActive(result.status)) {
          const deadline = Date.now() + timeout;
          const POLL_INTERVAL = 200; // ms
          while (Date.now() < deadline && isActive(result.status)) {
            await sleep(Math.min(POLL_INTERVAL, deadline - Date.now()));
            result = await provider.poll(ws.workspaceId, sessionId, requestId);
          }
        }

        const effectiveDetail = detail ?? 'full';

        return jsonContent(applyDetailLevel(result, effectiveDetail));
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );

  // ----- abort -------------------------------------------------------------
  server.registerTool(
    'abort',
    {
      title: 'Abort Request',
      description: 'Abort an in-progress request.',
      inputSchema: {
        workspace: z.string().describe('Workspace ID or project directory path'),
        sessionId: z.string().describe('Session ID'),
        requestId: z.string().describe('Request ID to abort'),
      },
    },
    async ({ workspace, sessionId, requestId }) => {
      try {
        const ws = state.requireWorkspace(workspace);
        const provider = state.getProvider(ws.providerName);
        const result = await provider.abort(ws.workspaceId, sessionId, requestId);
        return jsonContent(result);
      } catch (err) {
        return toMcpErrorContent(err);
      }
    },
  );
}
