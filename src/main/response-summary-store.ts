/**
 * Response summary card below island when chat is closed (HermesPet ResponseSummaryWindowController).
 */

import type { ResponseSummaryPayload, ResponseSummarySnapshot } from '../shared/response-summary-types';
import { compressResponseSummary, EMPTY_RESPONSE_SUMMARY } from '../shared/response-summary-types';
import { getThreadById } from './assistant-store';
import { isChatWindowVisible } from './chat-window';
import { getPermissionUiSnapshot } from './permission-store';

type Broadcaster = (snapshot: ResponseSummarySnapshot) => void;

let broadcast: Broadcaster | null = null;
let active: ResponseSummaryPayload | null = null;
let copied = false;
let autoDismissTimer: ReturnType<typeof setTimeout> | null = null;

const AUTO_DISMISS_MS = 8000;

export function setResponseSummaryBroadcaster(fn: Broadcaster): void {
  broadcast = fn;
  fn(getResponseSummarySnapshot());
}

export function getResponseSummarySnapshot(): ResponseSummarySnapshot {
  return { summary: active, copied };
}

function emit(): void {
  broadcast?.(getResponseSummarySnapshot());
}

function cancelAutoDismiss(): void {
  if (autoDismissTimer !== null) {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
  }
}

function scheduleAutoDismiss(): void {
  cancelAutoDismiss();
  autoDismissTimer = setTimeout(() => {
    autoDismissTimer = null;
    dismissResponseSummary('timeout');
  }, AUTO_DISMISS_MS);
}

export function dismissResponseSummary(_reason?: string): void {
  if (active === null && !copied) return;
  cancelAutoDismiss();
  active = null;
  copied = false;
  emit();
}

export function showResponseSummary(input: {
  readonly threadId: string;
  readonly content: string;
  readonly engineId: string;
}): boolean {
  const perm = getPermissionUiSnapshot();
  if (perm.permission !== null || perm.question !== null) return false;
  if (isChatWindowVisible()) return false;

  const summary = compressResponseSummary(input.content);
  if (summary.length === 0) return false;

  active = {
    id: `sum_${Date.now()}`,
    threadId: input.threadId,
    summary,
    fullContent: input.content,
    engineId: input.engineId,
    createdAt: Date.now(),
  };
  copied = false;
  emit();
  scheduleAutoDismiss();
  return true;
}

export async function maybeShowResponseSummaryForThread(threadId: string): Promise<void> {
  const thread = await getThreadById(threadId);
  if (thread === undefined || thread.status !== 'done') return;

  const lastAssistant = [...thread.messages].reverse().find((m) => m.role === 'assistant');
  if (lastAssistant === undefined || lastAssistant.content.trim().length === 0) return;

  showResponseSummary({
    threadId: thread.id,
    content: lastAssistant.content,
    engineId: thread.engineId,
  });
}

export function markResponseSummaryCopied(): void {
  if (active === null) return;
  copied = true;
  emit();
  setTimeout(() => {
    if (copied) {
      copied = false;
      emit();
    }
  }, 1500);
}

export function pauseResponseSummaryDismiss(): void {
  cancelAutoDismiss();
}

export function resumeResponseSummaryDismiss(): void {
  if (active !== null) scheduleAutoDismiss();
}
