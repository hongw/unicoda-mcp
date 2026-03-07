import { describe, expect, it } from 'vitest';
import type { SessionEvent } from '@github/copilot-sdk';
import { mapSessionEvent, mapSessionEvents } from '../copilot-event-mapper.js';

function makeEvent(type: string, data: Record<string, unknown> = {}): SessionEvent {
  return {
    id: 'evt-1',
    type,
    timestamp: '2026-03-07T00:00:00Z',
    parentId: null,
    data,
  } as SessionEvent;
}

describe('mapSessionEvent', () => {
  it('should map user.message', () => {
    const result = mapSessionEvent(makeEvent('user.message', { content: 'Hello' }));
    expect(result).not.toBeNull();
    expect(result!.type).toBe('user');
    expect(result!.content).toBe('Hello');
  });

  it('should map assistant.message', () => {
    const result = mapSessionEvent(
      makeEvent('assistant.message', { content: 'Hi there', messageId: 'msg-1' }),
    );
    expect(result).not.toBeNull();
    expect(result!.type).toBe('assistant');
    expect(result!.content).toBe('Hi there');
    expect(result!.metadata?.messageId).toBe('msg-1');
  });

  it('should map tool.execution_start', () => {
    const result = mapSessionEvent(
      makeEvent('tool.execution_start', {
        toolName: 'read_file',
        toolCallId: 'tc-1',
        arguments: { path: 'src/main.ts' },
      }),
    );
    expect(result).not.toBeNull();
    expect(result!.type).toBe('tool_call');
    expect(result!.metadata?.toolName).toBe('read_file');
    expect(result!.metadata?.toolArgs).toEqual({ path: 'src/main.ts' });
  });

  it('should map tool.execution_complete', () => {
    const result = mapSessionEvent(
      makeEvent('tool.execution_complete', {
        toolCallId: 'tc-1',
        success: true,
        result: 'file contents',
      }),
    );
    expect(result).not.toBeNull();
    expect(result!.type).toBe('tool_result');
    expect(result!.content).toBe('file contents');
    expect(result!.metadata?.success).toBe(true);
  });

  it('should map session.error', () => {
    const result = mapSessionEvent(
      makeEvent('session.error', { message: 'Something went wrong', errorType: 'runtime' }),
    );
    expect(result).not.toBeNull();
    expect(result!.type).toBe('error');
    expect(result!.content).toBe('Something went wrong');
  });

  it('should map system.message', () => {
    const result = mapSessionEvent(
      makeEvent('system.message', { content: 'System info' }),
    );
    expect(result).not.toBeNull();
    expect(result!.type).toBe('system');
    expect(result!.content).toBe('System info');
  });

  it('should return null for session.idle', () => {
    const result = mapSessionEvent(makeEvent('session.idle'));
    expect(result).toBeNull();
  });

  it('should return null for assistant.message_delta', () => {
    const result = mapSessionEvent(makeEvent('assistant.message_delta'));
    expect(result).toBeNull();
  });

  it('should return null for unknown event types', () => {
    const result = mapSessionEvent(makeEvent('some.future.event'));
    expect(result).toBeNull();
  });
});

describe('mapSessionEvents', () => {
  it('should filter out null results', () => {
    const events = [
      makeEvent('user.message', { content: 'Hello' }),
      makeEvent('session.idle'),
      makeEvent('assistant.message', { content: 'World' }),
      makeEvent('assistant.message_delta', { deltaContent: 'x' }),
    ];

    const result = mapSessionEvents(events);
    expect(result).toHaveLength(2);
    expect(result[0].type).toBe('user');
    expect(result[1].type).toBe('assistant');
  });

  it('should return empty array for no mappable events', () => {
    const events = [makeEvent('session.idle'), makeEvent('session.start')];
    const result = mapSessionEvents(events);
    expect(result).toHaveLength(0);
  });
});
