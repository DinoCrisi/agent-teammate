/**
 * Renderer bridge for main-process assistant-store.
 */

import { useEffect, useState } from 'react';
import type {
  AppendAssistantMessageInput,
  AssistantMessage,
  AssistantStoreState,
  AssistantThread,
  CreateAssistantThreadInput,
  AssistantThreadStatus,
  PatchAssistantMessageInput,
} from '../../shared/assistant-types';

interface AssistantBridge {
  getState(): Promise<AssistantStoreState>;
  setActiveSlot(slot: number): Promise<AssistantStoreState>;
  getThreadBySlot(slot: number): Promise<AssistantThread | undefined>;
  createThread(input: CreateAssistantThreadInput): Promise<AssistantThread>;
  appendMessage(input: AppendAssistantMessageInput): Promise<unknown>;
  patchMessage(input: PatchAssistantMessageInput): Promise<void>;
  patchThread(
    threadId: string,
    patch: Partial<Pick<AssistantThread, 'status' | 'title' | 'sessionId' | 'cliRequestId'>>,
  ): Promise<AssistantThread | undefined>;
  setThreadStatus(threadId: string, status: AssistantThreadStatus): Promise<void>;
  onState(handler: (state: AssistantStoreState) => void): () => void;
  onExpand(handler: (payload: { contextText: string }) => void): () => void;
}

function bridge(): AssistantBridge | null {
  const w = globalThis as unknown as { asf?: { assistant?: AssistantBridge } };
  return w.asf?.assistant ?? null;
}

export function isAssistantBridgeAvailable(): boolean {
  return bridge() !== null;
}

export async function fetchAssistantState(): Promise<AssistantStoreState> {
  const b = bridge();
  if (b === null) return { threads: [], activeSlot: 0 };
  return b.getState();
}

export async function setAssistantActiveSlot(slot: number): Promise<void> {
  await bridge()?.setActiveSlot(slot);
}

export async function createAssistantThread(
  input: CreateAssistantThreadInput,
): Promise<AssistantThread | null> {
  const b = bridge();
  if (b === null) return null;
  return b.createThread(input);
}

export async function appendAssistantMessage(
  input: AppendAssistantMessageInput,
): Promise<AssistantMessage | null> {
  const b = bridge();
  if (b === null) return null;
  const result = await b.appendMessage(input);
  if (result === null || result === undefined || typeof result !== 'object') return null;
  return result as AssistantMessage;
}

export async function patchAssistantMessage(
  input: PatchAssistantMessageInput,
): Promise<void> {
  await bridge()?.patchMessage(input);
}

export async function patchAssistantThread(
  threadId: string,
  patch: Partial<Pick<AssistantThread, 'status' | 'title' | 'sessionId' | 'cliRequestId'>>,
): Promise<void> {
  await bridge()?.patchThread(threadId, patch);
}

export async function setAssistantThreadStatus(
  threadId: string,
  status: AssistantThreadStatus,
): Promise<void> {
  await bridge()?.setThreadStatus(threadId, status);
}

export function subscribeAssistantState(
  handler: (state: AssistantStoreState) => void,
): () => void {
  const b = bridge();
  if (b === null) {
    void fetchAssistantState().then(handler);
    return () => {};
  }
  void b.getState().then(handler);
  return b.onState(handler);
}

export function onIslandExpand(
  handler: (payload: { contextText: string }) => void,
): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onExpand(handler);
}

export function useAssistantStore(): AssistantStoreState {
  const [state, setState] = useState<AssistantStoreState>({ threads: [], activeSlot: 0 });
  useEffect(() => subscribeAssistantState(setState), []);
  return state;
}
