/**
 * Renderer bridge for response summary island card.
 */

import { useEffect, useState } from 'react';
import type { ResponseSummarySnapshot } from '../../shared/response-summary-types';
import { EMPTY_RESPONSE_SUMMARY } from '../../shared/response-summary-types';
import { toggleChatWindow } from './desktop-bridge';

interface ResponseSummaryBridge {
  getState(): Promise<ResponseSummarySnapshot>;
  dismiss(): Promise<ResponseSummarySnapshot>;
  copy(): Promise<ResponseSummarySnapshot>;
  hover(hovering: boolean): void;
  onState(handler: (snap: ResponseSummarySnapshot) => void): () => void;
}

function bridge(): ResponseSummaryBridge | null {
  const w = globalThis as unknown as { asf?: { responseSummary?: ResponseSummaryBridge } };
  return w.asf?.responseSummary ?? null;
}

export function useResponseSummary(): ResponseSummarySnapshot {
  const [state, setState] = useState<ResponseSummarySnapshot>(EMPTY_RESPONSE_SUMMARY);
  useEffect(() => {
    const b = bridge();
    if (b === null) return;
    let cancelled = false;
    void b.getState().then((snap) => {
      if (!cancelled) setState(snap);
    });
    const unsub = b.onState(setState);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);
  return state;
}

export async function dismissResponseSummaryCard(): Promise<void> {
  await bridge()?.dismiss();
}

export async function copyResponseSummary(): Promise<void> {
  await bridge()?.copy();
}

export function setResponseSummaryHover(hovering: boolean): void {
  bridge()?.hover(hovering);
}

export function openFullResponse(): void {
  void dismissResponseSummaryCard();
  toggleChatWindow();
}
