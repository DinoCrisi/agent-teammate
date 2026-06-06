/**
 * HermesPet-style assistant chat window — separate from the Dynamic Island pill.
 * Mirrors ChatWindowController.swift: resizable, anchored below island, frame persisted.
 */

import { app, BrowserWindow, ipcMain, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getIslandWindow, showSystemIsland } from './island-window';
import { CHAT_ALWAYS_ON_TOP_LEVEL } from './window-levels';

const CHAT_DEFAULT = { width: 420, height: 580 };
const CHAT_MIN = { width: 360, height: 360 };
const CHAT_MAX = { width: 1400, height: 1600 };
const ANCHOR_GAP = 8;

let chatWindow: BrowserWindow | null = null;
let appIsQuitting = false;

function preloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function rendererUrl(isDev: boolean, devUrl: string | undefined): string {
  if (isDev && devUrl !== undefined && devUrl.length > 0) {
    const sep = devUrl.includes('?') ? '&' : '?';
    return `${devUrl}${sep}shell=chat`;
  }
  const file = path.join(__dirname, '../renderer/index.html');
  return `file://${file}?shell=chat`;
}

function savedFramePath(): string {
  return path.join(app.getPath('userData'), 'hermes-chat-frame.json');
}

function loadSavedFrame(): Electron.Rectangle | null {
  try {
    const raw = fs.readFileSync(savedFramePath(), 'utf8');
    const parsed = JSON.parse(raw) as { x?: number; y?: number; width?: number; height?: number };
    if (
      typeof parsed.x === 'number'
      && typeof parsed.y === 'number'
      && typeof parsed.width === 'number'
      && typeof parsed.height === 'number'
      && parsed.width >= CHAT_MIN.width
      && parsed.height >= CHAT_MIN.height
    ) {
      return {
        x: Math.round(parsed.x),
        y: Math.round(parsed.y),
        width: Math.round(parsed.width),
        height: Math.round(parsed.height),
      };
    }
  } catch {
    // no saved frame yet
  }
  return null;
}

function saveChatFrame(bounds: Electron.Rectangle): void {
  try {
    fs.mkdirSync(path.dirname(savedFramePath()), { recursive: true });
    fs.writeFileSync(
      savedFramePath(),
      JSON.stringify({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      }),
      'utf8',
    );
  } catch {
    // non-fatal
  }
}

function clampChatBounds(rect: Electron.Rectangle): Electron.Rectangle {
  const display = screen.getDisplayMatching(rect);
  const { workArea } = display;
  const width = Math.min(CHAT_MAX.width, Math.max(CHAT_MIN.width, rect.width));
  const height = Math.min(CHAT_MAX.height, Math.max(CHAT_MIN.height, rect.height));
  let x = rect.x;
  let y = rect.y;
  x = Math.max(workArea.x + 8, Math.min(workArea.x + workArea.width - width - 8, x));
  y = Math.max(workArea.y + 8, Math.min(workArea.y + workArea.height - height - 8, y));
  return { x: Math.round(x), y: Math.round(y), width, height };
}

/** Default frame: centered under island pill (ChatWindowController.defaultFrame). */
function defaultChatBounds(): Electron.Rectangle {
  const island = getIslandWindow();
  const anchor = island !== null && !island.isDestroyed() ? island.getBounds() : null;
  const { workArea } = screen.getPrimaryDisplay();
  const width = CHAT_DEFAULT.width;
  let height = CHAT_DEFAULT.height;

  if (anchor !== null) {
    const topPadding = ANCHOR_GAP;
    const bottomMargin = 12;
    const chatTop = anchor.y + anchor.height + topPadding;
    const available = workArea.y + workArea.height - chatTop - bottomMargin;
    height = Math.max(CHAT_MIN.height, Math.min(CHAT_DEFAULT.height, available));
    let x = anchor.x + anchor.width / 2 - width / 2;
    x = Math.max(workArea.x + 8, Math.min(workArea.x + workArea.width - width - 8, x));
    return clampChatBounds({
      x: Math.round(x),
      y: Math.round(chatTop),
      width,
      height,
    });
  }

  return clampChatBounds({
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height * 0.12),
    width,
    height,
  });
}

async function ensureChatWindow(isDev: boolean, devUrl: string | undefined): Promise<BrowserWindow> {
  if (chatWindow !== null && !chatWindow.isDestroyed()) {
    return chatWindow;
  }

  const initial = clampChatBounds(loadSavedFrame() ?? defaultChatBounds());

  const win = new BrowserWindow({
    ...initial,
    minWidth: CHAT_MIN.width,
    minHeight: CHAT_MIN.height,
    maxWidth: CHAT_MAX.width,
    maxHeight: CHAT_MAX.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    resizable: true,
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

  await win.loadURL(rendererUrl(isDev, devUrl));
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, CHAT_ALWAYS_ON_TOP_LEVEL);

  win.on('close', (event) => {
    if (!appIsQuitting) {
      event.preventDefault();
      hideChatWindow();
    }
  });

  win.on('moved', () => {
    if (win.isVisible()) saveChatFrame(win.getBounds());
  });

  win.on('resized', () => {
    if (win.isVisible()) saveChatFrame(win.getBounds());
  });

  win.on('closed', () => {
    if (chatWindow === win) chatWindow = null;
  });

  chatWindow = win;
  return win;
}

export function getChatWindow(): BrowserWindow | null {
  const win = chatWindow;
  if (win === null || win.isDestroyed()) return null;
  return win;
}

export function isChatWindowVisible(): boolean {
  const win = getChatWindow();
  return win !== null && win.isVisible();
}

export function hideChatWindow(): void {
  const win = chatWindow;
  if (win !== null && !win.isDestroyed()) {
    saveChatFrame(win.getBounds());
    win.hide();
  }
}

export interface ChatOpenPayload {
  readonly contextText: string;
  readonly screenshotPath?: string;
  readonly screenshotWidth?: number;
  readonly screenshotHeight?: number;
  readonly ocrText?: string;
}

export async function showChatWindow(options: {
  readonly contextText?: string;
  readonly screenshotPath?: string;
  readonly screenshotWidth?: number;
  readonly screenshotHeight?: number;
  readonly ocrText?: string;
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
}): Promise<void> {
  const { dismissResponseSummary } = await import('./response-summary-store');
  dismissResponseSummary('chat-opened');

  const win = await ensureChatWindow(options.isDev, options.devUrl);
  await new Promise<void>((resolve) => {
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', () => resolve());
    } else {
      resolve();
    }
  });

  const saved = loadSavedFrame();
  if (saved === null) {
    win.setBounds(defaultChatBounds(), false);
  }

  if (!win.isVisible()) {
    const target = win.getBounds();
    const collapsed = {
      ...target,
      height: Math.max(CHAT_MIN.height, Math.round(target.height * 0.72)),
      y: target.y + (target.height - Math.max(CHAT_MIN.height, Math.round(target.height * 0.72))),
    };
    win.setBounds(collapsed, false);
    win.setOpacity(0);
    win.show();
    let step = 0;
    const steps = 10;
    const anim = setInterval(() => {
      step += 1;
      if (win.isDestroyed()) {
        clearInterval(anim);
        return;
      }
      const t = step / steps;
      const eased = 1 - (1 - t) ** 3;
      const height = Math.round(collapsed.height + (target.height - collapsed.height) * eased);
      const y = target.y + (target.height - height);
      win.setBounds({ ...target, y, height }, false);
      win.setOpacity(Math.min(1, eased));
      if (step >= steps) clearInterval(anim);
    }, 28);
  }

  win.focus();
  const payload: ChatOpenPayload = {
    contextText: options.contextText ?? '',
    screenshotPath: options.screenshotPath,
    screenshotWidth: options.screenshotWidth,
    screenshotHeight: options.screenshotHeight,
    ocrText: options.ocrText,
  };
  win.webContents.send('chat:open', payload);
}

export async function toggleChatWindow(options: {
  readonly contextText?: string;
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
}): Promise<void> {
  if (isChatWindowVisible()) {
    hideChatWindow();
    return;
  }
  await showChatWindow(options);
}

/** Ctrl+Shift+Space / tray: show island + open chat (HermesPet toggleChatWindow). */
export async function openAssistantChat(options: {
  readonly contextText?: string;
  readonly screenshotPath?: string;
  readonly screenshotWidth?: number;
  readonly screenshotHeight?: number;
  readonly ocrText?: string;
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
}): Promise<void> {
  await showSystemIsland({
    isDev: options.isDev,
    devUrl: options.devUrl,
    force: true,
  });
  await showChatWindow(options);
}

export function markChatWindowQuitting(): void {
  appIsQuitting = true;
}

export function registerChatWindowIpc(runtime: {
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
}): void {
  ipcMain.on('desktop:toggle-chat', (_event, contextText?: string) => {
    void toggleChatWindow({
      contextText: typeof contextText === 'string' ? contextText : '',
      isDev: runtime.isDev,
      devUrl: runtime.devUrl,
    });
  });

  ipcMain.on('desktop:hide-chat', () => {
    hideChatWindow();
  });

  ipcMain.on('desktop:show-chat', (_event, contextText?: string) => {
    void showChatWindow({
      contextText: typeof contextText === 'string' ? contextText : '',
      isDev: runtime.isDev,
      devUrl: runtime.devUrl,
    });
  });

  ipcMain.on('desktop:open-assistant-chat', (_event, contextText?: string) => {
    void openAssistantChat({
      contextText: typeof contextText === 'string' ? contextText : '',
      isDev: runtime.isDev,
      devUrl: runtime.devUrl,
    });
  });
}

export { CHAT_DEFAULT, CHAT_MIN, CHAT_MAX };
