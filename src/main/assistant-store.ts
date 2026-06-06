/**
 * Main-process assistant thread store — single source of truth for island + studio.
 */

import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AppendAssistantMessageInput,
  AssistantMessage,
  AssistantStoreState,
  AssistantThread,
  AssistantThreadStatus,
  CreateAssistantThreadInput,
  PatchAssistantMessageInput,
} from '../shared/assistant-types';
import { ASSISTANT_MAX_SLOTS } from '../shared/assistant-types';

type ChangeListener = (state: AssistantStoreState) => void;

let threads: AssistantThread[] = [];
let activeSlot = 0;
let loaded = false;
const listeners = new Set<ChangeListener>();
let nextId = 1;

function dbPath(): string {
  return path.join(app.getPath('userData'), 'assistant-threads.json');
}

function snapshot(): AssistantStoreState {
  return { threads: [...threads], activeSlot };
}

function emit(): void {
  const state = snapshot();
  for (const listener of [...listeners]) {
    try {
      listener(state);
    } catch {
      /* listener error */
    }
  }
}

async function persist(): Promise<void> {
  const payload = JSON.stringify({ threads, activeSlot, version: 1 }, null, 2);
  await fs.writeFile(dbPath(), payload, 'utf8');
}

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await fs.readFile(dbPath(), 'utf8');
    const parsed = JSON.parse(raw) as {
      threads?: AssistantThread[];
      activeSlot?: number;
    };
    if (Array.isArray(parsed.threads)) {
      threads = parsed.threads;
      for (const t of threads) {
        const num = Number.parseInt(t.id.replace(/\D/g, ''), 10);
        if (!Number.isNaN(num)) nextId = Math.max(nextId, num + 1);
      }
    }
    if (typeof parsed.activeSlot === 'number') {
      activeSlot = Math.min(ASSISTANT_MAX_SLOTS - 1, Math.max(0, parsed.activeSlot));
    }
  } catch {
    threads = [];
  }
}

export function subscribeAssistantStore(listener: ChangeListener): () => void {
  listeners.add(listener);
  void ensureLoaded().then(() => listener(snapshot()));
  return () => {
    listeners.delete(listener);
  };
}

export async function getAssistantState(): Promise<AssistantStoreState> {
  await ensureLoaded();
  return snapshot();
}

function makeId(): string {
  return `ath-${nextId++}-${Date.now().toString(36)}`;
}

function makeMsgId(): string {
  return `amsg-${nextId++}-${Date.now().toString(36)}`;
}

function findFreeSlot(): number {
  const used = new Set(threads.map((t) => t.slotIndex));
  for (let i = 0; i < ASSISTANT_MAX_SLOTS; i++) {
    if (!used.has(i)) return i;
  }
  return activeSlot;
}

export async function setActiveSlot(slot: number): Promise<AssistantStoreState> {
  await ensureLoaded();
  activeSlot = Math.min(ASSISTANT_MAX_SLOTS - 1, Math.max(0, slot));
  await persist();
  emit();
  return snapshot();
}

export async function getThreadBySlot(slot: number): Promise<AssistantThread | undefined> {
  await ensureLoaded();
  return threads.find((t) => t.slotIndex === slot);
}

export async function getThreadById(threadId: string): Promise<AssistantThread | undefined> {
  await ensureLoaded();
  return threads.find((t) => t.id === threadId);
}

export async function focusThreadByCliRequestId(requestId: string): Promise<boolean> {
  await ensureLoaded();
  const thread = threads.find((t) => t.cliRequestId === requestId);
  if (thread === undefined) return false;
  activeSlot = thread.slotIndex;
  await persist();
  emit();
  return true;
}

export async function createThread(
  input: CreateAssistantThreadInput,
): Promise<AssistantThread> {
  await ensureLoaded();
  const slotIndex =
    input.slotIndex !== undefined ? input.slotIndex : findFreeSlot();
  const existing = threads.find((t) => t.slotIndex === slotIndex);
  if (existing !== undefined) {
    activeSlot = slotIndex;
    await persist();
    emit();
    return existing;
  }
  const now = Date.now();
  const thread: AssistantThread = {
    id: makeId(),
    slotIndex,
    engineId: input.engineId,
    engineLocked: false,
    title: input.title ?? '新对话',
    messages: [],
    status: 'idle',
    agentName: input.engineId !== 'coordinator' ? input.engineId : undefined,
    createdAt: now,
    updatedAt: now,
  };
  threads.push(thread);
  activeSlot = slotIndex;
  await persist();
  emit();
  return thread;
}

export async function appendMessage(
  input: AppendAssistantMessageInput,
): Promise<AssistantMessage | null> {
  await ensureLoaded();
  const thread = threads.find((t) => t.id === input.threadId);
  if (thread === undefined) return null;
  const msg: AssistantMessage = {
    id: makeMsgId(),
    role: input.role,
    content: input.content,
    createdAt: Date.now(),
  };
  thread.messages.push(msg);
  thread.updatedAt = Date.now();
  if (input.role === 'user' && thread.title === '新对话') {
    thread.title = input.content.slice(0, 48) || '新对话';
  }
  if (input.role === 'user' && !thread.engineLocked) {
    thread.engineLocked = true;
  }
  await persist();
  emit();
  return msg;
}

export async function patchMessage(input: PatchAssistantMessageInput): Promise<void> {
  await ensureLoaded();
  const thread = threads.find((t) => t.id === input.threadId);
  if (thread === undefined) return;
  const idx = thread.messages.findIndex((m) => m.id === input.messageId);
  if (idx === -1) return;
  const prev = thread.messages[idx]!;
  thread.messages[idx] = { ...prev, content: input.content };
  thread.updatedAt = Date.now();
  if (input.persist !== false) {
    await persist();
  }
  emit();
}

export async function patchThread(
  threadId: string,
  patch: Partial<
    Pick<
      AssistantThread,
      'status' | 'title' | 'sessionId' | 'cliRequestId' | 'engineLocked' | 'engineId'
    >
  >,
): Promise<AssistantThread | undefined> {
  await ensureLoaded();
  const thread = threads.find((t) => t.id === threadId);
  if (thread === undefined) return undefined;
  Object.assign(thread, patch, { updatedAt: Date.now() });
  await persist();
  emit();
  return thread;
}

export async function setThreadStatus(
  threadId: string,
  status: AssistantThreadStatus,
): Promise<void> {
  await patchThread(threadId, { status });
  if (status === 'done') {
    const { maybeShowResponseSummaryForThread } = await import('./response-summary-store');
    void maybeShowResponseSummaryForThread(threadId);
  }
}
