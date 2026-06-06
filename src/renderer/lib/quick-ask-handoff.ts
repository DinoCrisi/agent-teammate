/**
 * Quick Ask overlay → main window handoff (separate BrowserWindows).
 */

export type QuickAskTarget = 'coordinator' | string;

export interface QuickAskSubmitPayload {
  readonly target: QuickAskTarget;
  readonly text: string;
}

interface QuickAskHandoffBridge {
  submitFromOverlay(payload: QuickAskSubmitPayload): void;
  onSubmit(handler: (payload: QuickAskSubmitPayload) => void): () => void;
}

function bridge(): QuickAskHandoffBridge | null {
  const w = globalThis as unknown as { asf?: { quickAsk?: QuickAskHandoffBridge } };
  return w.asf?.quickAsk ?? null;
}

export function submitQuickAskFromOverlay(payload: QuickAskSubmitPayload): void {
  bridge()?.submitFromOverlay(payload);
}

export function onQuickAskSubmit(handler: (payload: QuickAskSubmitPayload) => void): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onSubmit(handler);
}
