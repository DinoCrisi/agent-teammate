/**
 * Persist direct agent chat threads in localStorage (Multica-style multi-session).
 */

import type { AgentName } from '../../shared/types';

export interface AgentChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

/** One UI conversation thread; `cliSessionId` binds to CLI `--resume` when supported. */
export interface AgentChatThread {
  readonly id: string;
  readonly agentName: AgentName;
  title: string;
  cliSessionId?: string;
  /** When bound to another agent/thread's CLI session on the same platform. */
  linkedFrom?: {
    readonly agentName: AgentName;
    readonly threadId: string;
  };
  messages: AgentChatMessage[];
  readonly createdAt: number;
  updatedAt: number;
}

/** Linkable CLI session exposed by any agent on the same platform. */
export interface PlatformChatThreadRef {
  readonly agentName: AgentName;
  readonly threadId: string;
  readonly title: string;
  readonly cliSessionId: string;
  readonly updatedAt: number;
}

export interface AgentChatAgentState {
  activeThreadId: string;
  threads: AgentChatThread[];
}

const STORAGE_V1 = 'asf-agent-chat-v1';
const STORAGE_V2 = 'asf-agent-chat-v2';
const DEFAULT_TITLE = '新对话';

interface StoredV2 {
  readonly version: 2;
  readonly agents: Record<string, AgentChatAgentState>;
}

function storage(): Storage | null {
  return globalThis.localStorage ?? null;
}

function readV1(): Record<string, AgentChatMessage[]> {
  const ls = storage();
  if (ls === null) return {};
  const raw = ls.getItem(STORAGE_V1);
  if (raw === null) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, AgentChatMessage[]>;
  } catch {
    return {};
  }
}

function readV2Raw(): StoredV2 {
  const ls = storage();
  if (ls === null) return { version: 2, agents: {} };
  const raw = ls.getItem(STORAGE_V2);
  if (raw === null) return { version: 2, agents: {} };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { version: 2, agents: {} };
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 2 || typeof obj.agents !== 'object' || obj.agents === null) {
      return { version: 2, agents: {} };
    }
    return { version: 2, agents: obj.agents as Record<string, AgentChatAgentState> };
  } catch {
    return { version: 2, agents: {} };
  }
}

function writeV2(data: StoredV2): void {
  const ls = storage();
  if (ls === null) return;
  ls.setItem(STORAGE_V2, JSON.stringify(data));
}

function isValidMessage(value: unknown): value is AgentChatMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string'
  );
}

function isValidThread(value: unknown): value is AgentChatThread {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Record<string, unknown>;
  if (typeof t.id !== 'string' || typeof t.agentName !== 'string') return false;
  if (typeof t.title !== 'string' || typeof t.createdAt !== 'number') return false;
  if (typeof t.updatedAt !== 'number') return false;
  if (!Array.isArray(t.messages)) return false;
  if (t.cliSessionId !== undefined && typeof t.cliSessionId !== 'string') return false;
  if (t.linkedFrom !== undefined) {
    const lf = t.linkedFrom as Record<string, unknown>;
    if (typeof lf.agentName !== 'string' || typeof lf.threadId !== 'string') return false;
  }
  return t.messages.every(isValidMessage);
}

function normalizeAgentState(raw: unknown, agentName: AgentName): AgentChatAgentState {
  if (typeof raw !== 'object' || raw === null) {
    return { activeThreadId: '', threads: [] };
  }
  const bucket = raw as Record<string, unknown>;
  const threadsRaw = Array.isArray(bucket.threads) ? bucket.threads : [];
  const threads = threadsRaw.filter(isValidThread).map((t) => ({
    ...t,
    agentName,
    messages: [...t.messages],
  }));
  threads.sort((a, b) => b.updatedAt - a.updatedAt);
  let activeThreadId =
    typeof bucket.activeThreadId === 'string' ? bucket.activeThreadId : '';
  if (activeThreadId.length === 0 && threads.length > 0) {
    activeThreadId = threads[0]!.id;
  }
  if (activeThreadId.length > 0 && !threads.some((t) => t.id === activeThreadId)) {
    activeThreadId = threads[0]?.id ?? '';
  }
  return { activeThreadId, threads };
}

function migrateV1IntoV2(store: StoredV2): StoredV2 {
  const v1 = readV1();
  let changed = false;
  const agents = { ...store.agents };

  for (const [agentName, messages] of Object.entries(v1)) {
    if (!Array.isArray(messages) || messages.length === 0) continue;
    if (agents[agentName] !== undefined && agents[agentName]!.threads.length > 0) continue;

    const valid = messages.filter(isValidMessage);
    if (valid.length === 0) continue;

    const thread = createThreadRecord(agentName, titleFromFirstUserMessage(valid));
    thread.messages = valid;
    thread.updatedAt = Date.now();
    agents[agentName] = { activeThreadId: thread.id, threads: [thread] };
    changed = true;
  }

  return changed ? { version: 2, agents } : store;
}

let nextThreadSeq = 1;

export function makeThreadId(): string {
  return `thread-${nextThreadSeq++}-${Date.now().toString(36)}`;
}

export function titleFromFirstUserMessage(messages: readonly AgentChatMessage[]): string {
  const first = messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
  if (first === undefined) return DEFAULT_TITLE;
  const text = first.content.trim().replace(/\s+/g, ' ');
  return text.length <= 40 ? text : `${text.slice(0, 37)}…`;
}

function createThreadRecord(agentName: AgentName, title = DEFAULT_TITLE): AgentChatThread {
  const now = Date.now();
  return {
    id: makeThreadId(),
    agentName,
    title,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Load threads + active id for an agent (migrates v1 on first access). */
export function loadAgentChatState(agentName: AgentName): AgentChatAgentState {
  if (agentName.length === 0) {
    return { activeThreadId: '', threads: [] };
  }

  let store = readV2Raw();
  const migrated = migrateV1IntoV2(store);
  if (migrated !== store) {
    writeV2(migrated);
  }
  store = migrated;

  return normalizeAgentState(store.agents[agentName], agentName);
}

/** Persist agent bucket (creates empty bucket if missing). */
export function saveAgentChatState(
  agentName: AgentName,
  state: AgentChatAgentState,
): void {
  if (agentName.length === 0) return;
  const store = readV2Raw();
  const threads = state.threads.map((t) => ({
    ...t,
    agentName,
    messages: t.messages.map((m) => ({ ...m })),
  }));
  store.agents[agentName] = {
    activeThreadId: state.activeThreadId,
    threads,
  };
  writeV2(store);
}

/** Create a new empty thread and make it active. */
export function createAgentChatThread(agentName: AgentName): AgentChatThread {
  const state = loadAgentChatState(agentName);
  const thread = createThreadRecord(agentName);
  const next: AgentChatAgentState = {
    activeThreadId: thread.id,
    threads: [thread, ...state.threads],
  };
  saveAgentChatState(agentName, next);
  return thread;
}

export function getActiveThread(state: AgentChatAgentState): AgentChatThread | undefined {
  if (state.activeThreadId.length === 0) return undefined;
  return state.threads.find((t) => t.id === state.activeThreadId);
}

/** @deprecated Use loadAgentChatState + getActiveThread */
export function loadAgentChatHistory(agentName: AgentName): AgentChatMessage[] {
  const thread = getActiveThread(loadAgentChatState(agentName));
  return thread?.messages ?? [];
}

/** @deprecated Use saveAgentChatState */
export function saveAgentChatHistory(
  agentName: AgentName,
  messages: readonly AgentChatMessage[],
): void {
  const state = loadAgentChatState(agentName);
  let thread = getActiveThread(state);
  if (thread === undefined) {
    thread = createThreadRecord(agentName);
    state.threads = [thread, ...state.threads];
    state.activeThreadId = thread.id;
  }
  thread.messages = messages.map((m) => ({ ...m }));
  thread.updatedAt = Date.now();
  if (thread.title === DEFAULT_TITLE && messages.length > 0) {
    thread.title = titleFromFirstUserMessage(messages);
  }
  saveAgentChatState(agentName, state);
}

/** All resumable CLI sessions on the same platform (Multica: shared runtime, per-agent personas). */
export function listPlatformChatThreads(
  platform: string,
  configs: readonly { readonly name: string; readonly platform: string }[],
  options?: {
    readonly excludeAgent?: AgentName;
    readonly excludeThreadId?: string;
  },
): PlatformChatThreadRef[] {
  if (platform.length === 0) return [];

  const agentsOnPlatform = configs
    .filter((c) => c.name.length > 0 && c.platform === platform)
    .map((c) => c.name);

  const out: PlatformChatThreadRef[] = [];
  for (const agentName of agentsOnPlatform) {
    const state = loadAgentChatState(agentName);
    for (const thread of state.threads) {
      if (thread.cliSessionId === undefined || thread.cliSessionId.length === 0) continue;
      if (
        options?.excludeAgent === agentName &&
        options.excludeThreadId === thread.id
      ) {
        continue;
      }
      out.push({
        agentName,
        threadId: thread.id,
        title: thread.title,
        cliSessionId: thread.cliSessionId,
        updatedAt: thread.updatedAt,
      });
    }
  }
  out.sort((a, b) => b.updatedAt - a.updatedAt);
  return out;
}
