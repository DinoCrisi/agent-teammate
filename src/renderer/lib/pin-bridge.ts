/**
 * Renderer bridge for desktop pin cards.
 */

import { useEffect, useState } from 'react';
import type { PinAddResult, PinCard, PinStoreSnapshot } from '../../shared/pin-types';

const EMPTY_PINS: PinStoreSnapshot = { pins: [], maxPins: 12 };

interface PinBridge {
  getState(): Promise<PinStoreSnapshot>;
  getById(pinId: string): Promise<PinCard | undefined>;
  add(input: {
    content: string;
    modeLabel?: string;
    title?: string;
    sourceMessageId?: string;
  }): Promise<PinAddResult>;
  remove(pinId: string): Promise<PinStoreSnapshot>;
  openInChat(content: string): void;
  closeWindow(): void;
  onState(handler: (snap: PinStoreSnapshot) => void): () => void;
}

function bridge(): PinBridge | null {
  const w = globalThis as unknown as { asf?: { pin?: PinBridge } };
  return w.asf?.pin ?? null;
}

export function usePinStore(): PinStoreSnapshot {
  const [state, setState] = useState<PinStoreSnapshot>(EMPTY_PINS);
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

export async function pinContent(input: {
  readonly content: string;
  readonly modeLabel?: string;
  readonly title?: string;
  readonly sourceMessageId?: string;
}): Promise<PinAddResult | null> {
  const b = bridge();
  if (b === null) return null;
  return b.add(input);
}

export async function fetchPinById(pinId: string): Promise<PinCard | undefined> {
  const b = bridge();
  if (b === null) return undefined;
  return b.getById(pinId);
}

export function openPinInChat(content: string): void {
  bridge()?.openInChat(content);
}

export function closePinWindow(): void {
  bridge()?.closeWindow();
}

export async function unpinCard(pinId: string): Promise<void> {
  await bridge()?.remove(pinId);
}
