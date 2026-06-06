import { describe, expect, it, vi } from 'vitest';
import { ClaudeStreamParser } from './claude-stream-parser';

describe('ClaudeStreamParser tool events', () => {
  it('emits tool_started on assistant tool_use blocks', () => {
    const started: string[] = [];
    const parser = new ClaudeStreamParser({
      onToolStarted: (t) => started.push(t.name),
    });
    parser.push(
      [
        '{"type":"assistant","message":{"role":"assistant","content":[',
        '{"type":"tool_use","id":"tu_1","name":"Read","input":{"file_path":"/proj/README.md"}}',
        ']}}',
      ].join('') + '\n',
    );
    expect(started).toEqual(['Read']);
  });

  it('emits tool_ended on user tool_result', () => {
    const ended: string[] = [];
    const parser = new ClaudeStreamParser({
      onToolStarted: () => {},
      onToolEnded: (id) => ended.push(id),
    });
    parser.push(
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"tu_1","name":"Bash","input":{"command":"ls"}}]}}\n',
    );
    parser.push(
      '{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"tu_1","content":"ok"}]}}\n',
    );
    expect(ended).toEqual(['tu_1']);
  });

  it('dedupes tool_started by id', () => {
    const count = vi.fn();
    const parser = new ClaudeStreamParser({ onToolStarted: () => count() });
    const line =
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"tu_x","name":"Read","input":{}}]}}\n';
    parser.push(line);
    parser.push(line);
    expect(count).toHaveBeenCalledTimes(1);
  });
});
