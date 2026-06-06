import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  consumeQuickAskAgentPending,
  pushQuickAskAgentPending,
  subscribeQuickAskAgentPending,
} from './quick-ask-pending';

describe('quick-ask-pending', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  test('round-trips via memory', () => {
    pushQuickAskAgentPending({
      agentName: '@claude',
      text: 'Hello agent',
      autoSubmit: true,
    });
    const taken = consumeQuickAskAgentPending('@claude');
    expect(taken).toEqual({
      agentName: '@claude',
      text: 'Hello agent',
      autoSubmit: true,
    });
    expect(consumeQuickAskAgentPending('@claude')).toBeNull();
  });

  test('notifies subscribers immediately', () => {
    const handler = vi.fn();
    const unsub = subscribeQuickAskAgentPending(handler);
    pushQuickAskAgentPending({
      agentName: '@codex',
      text: 'Ping',
      autoSubmit: false,
    });
    expect(handler).toHaveBeenCalledWith({
      agentName: '@codex',
      text: 'Ping',
      autoSubmit: false,
    });
    unsub();
  });

  test('reads legacy plain string from sessionStorage', () => {
    sessionStorage.setItem('asf-quick-ask:@worker', 'legacy text');
    expect(consumeQuickAskAgentPending('@worker')).toEqual({
      agentName: '@worker',
      text: 'legacy text',
      autoSubmit: false,
    });
  });
});
