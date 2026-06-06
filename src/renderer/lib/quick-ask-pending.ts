/**
 * Handoff from Quick Ask / task dispatch → Agent Chat (prefill + optional auto-submit).
 * Uses in-memory queue (same tab) plus sessionStorage (navigation safety).
 */

import type { AgentName } from '../../shared/types';

export interface QuickAskAgentPending {
  readonly agentName: AgentName;
  readonly text: string;
  readonly autoSubmit: boolean;
}

const STORAGE_PREFIX = 'asf-quick-ask:';

let memory: QuickAskAgentPending | null = null;
const listeners = new Set<(pending: QuickAskAgentPending) => void>();

function storageKey(agentName: AgentName): string {
  return `${STORAGE_PREFIX}${agentName}`;
}

function writeStorage(pending: QuickAskAgentPending): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(
    storageKey(pending.agentName),
    JSON.stringify({ text: pending.text, autoSubmit: pending.autoSubmit }),
  );
}

function readStorage(agentName: AgentName): QuickAskAgentPending | null {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(storageKey(agentName));
  if (raw === null || raw.length === 0) return null;
  sessionStorage.removeItem(storageKey(agentName));
  try {
    const parsed = JSON.parse(raw) as { text?: string; autoSubmit?: boolean };
    if (typeof parsed.text === 'string' && parsed.text.length > 0) {
      return { agentName, text: parsed.text, autoSubmit: parsed.autoSubmit === true };
    }
  } catch {
    return { agentName, text: raw, autoSubmit: false };
  }
  return null;
}

export function pushQuickAskAgentPending(pending: QuickAskAgentPending): void {
  memory = pending;
  writeStorage(pending);
  for (const listener of listeners) listener(pending);
}

export function consumeQuickAskAgentPending(agentName: AgentName): QuickAskAgentPending | null {
  if (memory !== null && memory.agentName === agentName) {
    const value = memory;
    memory = null;
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(storageKey(agentName));
    }
    return value;
  }
  return readStorage(agentName);
}

export function subscribeQuickAskAgentPending(
  handler: (pending: QuickAskAgentPending) => void,
): () => void {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}
