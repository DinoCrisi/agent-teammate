/**
 * Persisted pin cards — ~/.config/userData/pins.json
 */

import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PinAddResult, PinCard, PinStoreSnapshot } from '../shared/pin-types';
import { PIN_MAX_COUNT } from '../shared/pin-types';

async function syncWindows(): Promise<void> {
  try {
    const { syncPinWindows } = await import('./pin-window-manager');
    await syncPinWindows();
  } catch {
    /* optional during tests */
  }
}

let pins: PinCard[] = [];
let broadcast: ((snap: PinStoreSnapshot) => void) | null = null;

function pinsPath(): string {
  return path.join(app.getPath('userData'), 'pins.json');
}

function snapshot(): PinStoreSnapshot {
  return { pins: [...pins], maxPins: PIN_MAX_COUNT };
}

function emit(): void {
  broadcast?.(snapshot());
}

function load(): void {
  try {
    const raw = fs.readFileSync(pinsPath(), 'utf8');
    const parsed = JSON.parse(raw) as PinCard[];
    if (Array.isArray(parsed)) {
      pins = parsed.filter(
        (p) =>
          typeof p.id === 'string'
          && typeof p.title === 'string'
          && typeof p.content === 'string'
          && typeof p.pinnedAt === 'number',
      );
    }
  } catch {
    pins = [];
  }
}

function persist(): void {
  fs.mkdirSync(path.dirname(pinsPath()), { recursive: true });
  fs.writeFileSync(pinsPath(), JSON.stringify(pins, null, 2), 'utf8');
}

function summarizeTitle(content: string): string {
  const line = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (line === undefined) return 'Pin';
  const cleaned = line.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '').slice(0, 48);
  return cleaned.length > 0 ? cleaned : 'Pin';
}

export function bootstrapPinStore(): void {
  load();
  void syncWindows();
}

export function setPinBroadcaster(fn: (snap: PinStoreSnapshot) => void): void {
  broadcast = fn;
  fn(snapshot());
}

export function getPinSnapshot(): PinStoreSnapshot {
  return snapshot();
}

export function addPin(input: {
  readonly content: string;
  readonly modeLabel?: string;
  readonly title?: string;
  readonly sourceMessageId?: string;
}): PinAddResult {
  const content = input.content.trim();
  if (content.length === 0) return 'duplicate';
  if (pins.some((p) => p.content === content)) return 'duplicate';
  if (pins.length >= PIN_MAX_COUNT) return 'full';

  const pin: PinCard = {
    id: crypto.randomUUID(),
    title: input.title?.trim() || summarizeTitle(content),
    content,
    modeLabel: input.modeLabel?.trim() || '助手',
    pinnedAt: Date.now(),
    sourceMessageId: input.sourceMessageId,
  };
  pins.unshift(pin);
  persist();
  emit();
  void syncWindows();
  return 'added';
}

export function removePin(pinId: string): void {
  const before = pins.length;
  pins = pins.filter((p) => p.id !== pinId);
  if (pins.length !== before) {
    persist();
    emit();
    void syncWindows();
  }
}
