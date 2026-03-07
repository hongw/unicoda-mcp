import type { SessionEvent } from '@github/copilot-sdk';
import type { Message } from '../types.js';

/**
 * Map a Copilot SDK `SessionEvent` to our unified `Message` type.
 * Returns `null` for event types we don't surface to the caller.
 */
export function mapSessionEvent(event: SessionEvent): Message | null {
  const timestamp = event.timestamp ?? new Date().toISOString();

  switch (event.type) {
    // ----- User messages -----
    case 'user.message':
      return {
        type: 'user',
        content: (event.data as { content?: string }).content ?? '',
        timestamp,
        metadata: {
          messageId: event.id,
        },
      };

    // ----- Assistant messages -----
    case 'assistant.message':
      return {
        type: 'assistant',
        content: (event.data as { content?: string }).content ?? '',
        timestamp,
        metadata: {
          messageId: (event.data as { messageId?: string }).messageId ?? event.id,
        },
      };

    // ----- Tool calls -----
    case 'tool.execution_start': {
      const data = event.data as {
        toolCallId?: string;
        toolName?: string;
        arguments?: unknown;
      };
      return {
        type: 'tool_call',
        content: `Calling ${data.toolName ?? 'unknown tool'}...`,
        timestamp,
        metadata: {
          toolName: data.toolName,
          toolArgs: data.arguments,
          toolCallId: data.toolCallId,
        },
      };
    }

    // ----- Tool results -----
    case 'tool.execution_complete': {
      const data = event.data as {
        toolCallId?: string;
        toolName?: string;
        success?: boolean;
        result?: unknown;
        error?: string;
      };
      return {
        type: 'tool_result',
        content: data.error ?? (typeof data.result === 'string' ? data.result : JSON.stringify(data.result ?? '')),
        timestamp,
        metadata: {
          toolName: data.toolName,
          toolResult: data.result,
          toolCallId: data.toolCallId,
          success: data.success,
        },
      };
    }

    // ----- Session errors -----
    case 'session.error': {
      const data = event.data as { message?: string; errorType?: string };
      return {
        type: 'error',
        content: data.message ?? 'Unknown error',
        timestamp,
        metadata: {
          errorType: data.errorType,
        },
      };
    }

    // ----- System / info -----
    case 'system.message':
      return {
        type: 'system',
        content: (event.data as { content?: string }).content ?? '',
        timestamp,
      };

    case 'session.info':
    case 'session.warning':
      return {
        type: 'system',
        content: (event.data as { message?: string }).message ?? '',
        timestamp,
        metadata: {
          infoType: (event.data as { infoType?: string; warningType?: string }).infoType ??
            (event.data as { warningType?: string }).warningType,
        },
      };

    // ----- Events we silently skip -----
    case 'session.start':
    case 'session.resume':
    case 'session.idle':
    case 'session.title_changed':
    case 'session.model_change':
    case 'session.mode_changed':
    case 'session.plan_changed':
    case 'session.workspace_file_changed':
    case 'session.compaction_start':
    case 'session.compaction_complete':
    case 'session.task_complete':
    case 'session.shutdown':
    case 'session.context_changed':
    case 'session.usage_info':
    case 'session.truncation':
    case 'session.snapshot_rewind':
    case 'session.handoff':
    case 'assistant.turn_start':
    case 'assistant.turn_end':
    case 'assistant.intent':
    case 'assistant.reasoning':
    case 'assistant.reasoning_delta':
    case 'assistant.streaming_delta':
    case 'assistant.message_delta':
    case 'assistant.usage':
    case 'abort':
    case 'tool.user_requested':
    case 'tool.execution_partial_result':
    case 'tool.execution_progress':
    case 'pending_messages.modified':
    case 'skill.invoked':
    case 'hook.start':
    case 'hook.end':
      return null;

    default:
      // Unknown event type — skip
      return null;
  }
}

/**
 * Map an array of `SessionEvent[]` to `Message[]`, filtering out null entries.
 */
export function mapSessionEvents(events: SessionEvent[]): Message[] {
  const messages: Message[] = [];
  for (const event of events) {
    const mapped = mapSessionEvent(event);
    if (mapped) messages.push(mapped);
  }
  return messages;
}
