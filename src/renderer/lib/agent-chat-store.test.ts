import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createAgentChatThread,
  listPlatformChatThreads,
  loadAgentChatHistory,
  loadAgentChatState,
  saveAgentChatHistory,
  saveAgentChatState,
  type AgentChatMessage,
} from './agent-chat-store';

const STORAGE_V1 = 'asf-agent-chat-v1';
const STORAGE_V2 = 'asf-agent-chat-v2';

describe('agent-chat-store', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('returns empty history for unknown agents', () => {
    expect(loadAgentChatHistory('@claude')).toEqual([]);
    expect(loadAgentChatState('@claude').threads).toEqual([]);
  });

  it('round-trips messages via legacy API into a single thread', () => {
    const msgs: AgentChatMessage[] = [
      { id: '1', role: 'user', content: '你好' },
      { id: '2', role: 'assistant', content: '你好！' },
    ];
    saveAgentChatHistory('@claude', msgs);

    expect(loadAgentChatHistory('@claude')).toEqual(msgs);
    const state = loadAgentChatState('@claude');
    expect(state.threads).toHaveLength(1);
    expect(state.threads[0]?.title).toBe('你好');
  });

  it('supports multiple threads per agent', () => {
    createAgentChatThread('@claude');
    createAgentChatThread('@claude');
    const state = loadAgentChatState('@claude');
    expect(state.threads).toHaveLength(2);
  });

  it('migrates v1 storage into v2 thread', () => {
    globalThis.localStorage.setItem(
      STORAGE_V1,
      JSON.stringify({
        '@claude': [{ id: '1', role: 'user', content: 'legacy' }],
      }),
    );

    const state = loadAgentChatState('@claude');
    expect(state.threads).toHaveLength(1);
    expect(state.threads[0]?.messages[0]?.content).toBe('legacy');
    expect(globalThis.localStorage.getItem(STORAGE_V2)).not.toBeNull();
  });

  it('clears legacy entry when saving empty list', () => {
    saveAgentChatHistory('@claude', [{ id: '1', role: 'user', content: 'x' }]);
    saveAgentChatHistory('@claude', []);
    expect(loadAgentChatHistory('@claude')).toEqual([]);
    expect(globalThis.localStorage.getItem(STORAGE_V1)).toBeNull();
  });

  it('lists resumable sessions across agents on the same platform', () => {
    saveAgentChatState('@claude', {
      activeThreadId: 't1',
      threads: [
        {
          id: 't1',
          agentName: '@claude',
          title: 'A',
          cliSessionId: 'sess-a',
          messages: [],
          createdAt: 1,
          updatedAt: 2,
        },
      ],
    });
    saveAgentChatState('@claude-2', {
      activeThreadId: 't2',
      threads: [
        {
          id: 't2',
          agentName: '@claude-2',
          title: 'B',
          cliSessionId: 'sess-b',
          messages: [],
          createdAt: 1,
          updatedAt: 3,
        },
      ],
    });

    const links = listPlatformChatThreads('cli:claude', [
      { name: '@claude', platform: 'cli:claude' },
      { name: '@claude-2', platform: 'cli:claude' },
    ]);

    expect(links).toHaveLength(2);
    expect(links[0]?.cliSessionId).toBe('sess-b');
    expect(links.map((l) => l.agentName).sort()).toEqual(['@claude', '@claude-2']);
  });
});
