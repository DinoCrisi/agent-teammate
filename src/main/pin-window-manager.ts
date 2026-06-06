/**
 * Desktop Pin floating windows — HermesPet PinCardOverlay port (simplified).
 */

import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import type { PinCard } from '../shared/pin-types';
import { getPinSnapshot } from './pin-store';
import { CHAT_ALWAYS_ON_TOP_LEVEL } from './window-levels';

const PIN_SIZE = { width: 280, height: 132 };
const PIN_GAP = 12;
const PIN_MARGIN = 16;

const windows = new Map<string, BrowserWindow>();

function preloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function rendererUrl(isDev: boolean, devUrl: string | undefined, pinId: string): string {
  const query = `shell=pin&pinId=${encodeURIComponent(pinId)}`;
  if (isDev && devUrl !== undefined && devUrl.length > 0) {
    const sep = devUrl.includes('?') ? '&' : '?';
    return `${devUrl}${sep}${query}`;
  }
  const file = path.join(__dirname, '../renderer/index.html');
  return `file://${file}?${query}`;
}

function defaultBounds(index: number): Electron.Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  const x = workArea.x + workArea.width - PIN_SIZE.width - PIN_MARGIN;
  const y = workArea.y + PIN_MARGIN + index * (PIN_SIZE.height + PIN_GAP);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: PIN_SIZE.width,
    height: PIN_SIZE.height,
  };
}

export interface PinWindowRuntime {
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
  readonly openChat: (content: string) => void;
}

let runtime: PinWindowRuntime | null = null;

export function setPinWindowRuntime(next: PinWindowRuntime): void {
  runtime = next;
}

async function ensurePinWindow(
  pin: PinCard,
  index: number,
): Promise<BrowserWindow> {
  const existing = windows.get(pin.id);
  if (existing !== undefined && !existing.isDestroyed()) {
    return existing;
  }

  const rt = runtime;
  if (rt === null) throw new Error('pin window runtime not configured');

  const win = new BrowserWindow({
    ...defaultBounds(index),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    hasShadow: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await win.loadURL(rendererUrl(rt.isDev, rt.devUrl, pin.id));
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, CHAT_ALWAYS_ON_TOP_LEVEL);

  win.on('closed', () => {
    windows.delete(pin.id);
  });

  win.on('moved', () => {
    if (win.isDestroyed()) return;
    // User drag — keep position until removed.
  });

  windows.set(pin.id, win);
  return win;
}

export async function syncPinWindows(): Promise<void> {
  const snap = getPinSnapshot();
  const ids = new Set(snap.pins.map((p) => p.id));

  for (const [id, win] of windows) {
    if (!ids.has(id) && !win.isDestroyed()) {
      win.close();
    }
  }

  for (let i = 0; i < snap.pins.length; i++) {
    const pin = snap.pins[i];
    if (pin === undefined) continue;
    const win = await ensurePinWindow(pin, i);
    if (!win.isVisible()) win.show();
  }
}

export function closeAllPinWindows(): void {
  for (const win of windows.values()) {
    if (!win.isDestroyed()) win.close();
  }
  windows.clear();
}

export function openPinInChat(content: string): void {
  runtime?.openChat(content);
}

export function getPinById(pinId: string): PinCard | undefined {
  return getPinSnapshot().pins.find((p) => p.id === pinId);
}
