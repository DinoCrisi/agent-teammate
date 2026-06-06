import { describe, expect, it, vi } from 'vitest';
import { CodexStreamParser } from './codex-stream-parser';

describe('CodexStreamParser', () => {
  it('emits tool started/ended for command_execution items', () => {
    const onToolStarted = vi.fn();
    const onToolEnded = vi.fn();
    const parser = new CodexStreamParser({ onToolStarted, onToolEnded });

    parser.push(
      '{"type":"item.started","item":{"type":"command_execution","id":"ce_1","command":"ls -la"}}\n',
    );
    parser.push(
      '{"type":"item.completed","item":{"type":"command_execution","id":"ce_1","command":"ls -la","status":"completed"}}\n',
    );
    parser.flush();

    expect(onToolStarted).toHaveBeenCalledTimes(1);
    expect(onToolStarted.mock.calls[0]?.[0]?.name).toBe('command_execution');
    expect(onToolEnded).toHaveBeenCalledWith('ce_1');
  });

  it('ignores agent_message lines', () => {
    const onToolStarted = vi.fn();
    const parser = new CodexStreamParser({ onToolStarted });
    parser.push(
      '{"type":"item.completed","item":{"type":"agent_message","text":"hello"}}\n',
    );
    parser.flush();
    expect(onToolStarted).not.toHaveBeenCalled();
  });
});
