import { describe, expect, it } from 'vitest';
import {
  ClaudeStreamParser,
  parseClaudeStreamJson,
  resolveClaudeSessionId,
} from './claude-stream-parser';

describe('ClaudeStreamParser', () => {
  it('ignores hook/system noise and extracts assistant text', () => {
    const parser = new ClaudeStreamParser();
    parser.push(
      '{"type":"system","subtype":"hook_started","hook_name":"SessionStart:startup"}\n',
    );
    const mid = parser.push(
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"thinking","thinking":"hidden"}]}}\n',
    );
    expect(mid).toBe('');

    const text = parser.push(
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"你好！"}]}}\n',
    );
    expect(text).toBe('你好！');

    const final = parser.push(
      '{"type":"result","subtype":"success","result":"你好！我是 Claude Code。"}\n',
    );
    expect(final).toBe('你好！我是 Claude Code。');
  });

  it('captures session_id from init and result events', () => {
    const parser = new ClaudeStreamParser();
    parser.push(
      '{"type":"system","subtype":"init","session_id":"sess-abc-123"}\n',
    );
    expect(parser.getSessionId()).toBe('sess-abc-123');

    parser.push(
      '{"type":"result","subtype":"success","session_id":"sess-abc-123","result":"ok"}\n',
    );
    expect(parser.resolveSessionId(undefined, false)).toBe('sess-abc-123');
  });

  it('parseClaudeStreamJson handles multi-line stdout', () => {
    const stdout = [
      '{"type":"system","subtype":"init","model":"claude-sonnet-4-5"}',
      '{"type":"assistant","message":{"content":[{"type":"text","text":"Hi there"}]}}',
      '{"type":"result","subtype":"success","result":"Hi there"}',
    ].join('\n');
    expect(parseClaudeStreamJson(stdout)).toBe('Hi there');
  });
});

describe('resolveClaudeSessionId', () => {
  it('clears resume when failed run emitted a different session (Multica)', () => {
    expect(resolveClaudeSessionId('old-sess', 'new-sess', true)).toBeUndefined();
  });

  it('keeps emitted id on success', () => {
    expect(resolveClaudeSessionId('old-sess', 'new-sess', false)).toBe('new-sess');
  });
});
