/**
 * HermesPet-style floating Quick Ask — system overlay, not the main window.
 */

import { BrowserWindow, clipboard, ipcMain, screen } from 'electron';
import path from 'node:path';
import { applyMainWindowLayout, type WindowAppMode } from './window-layout';
import { QUICK_ASK_ALWAYS_ON_TOP_LEVEL } from './window-levels';

interface QuickAskSubmitPayload {
  readonly target: string;
  readonly text: string;
}

const QUICK_ASK_SIZE = { width: 680, height: 400 };

let quickAskWindow: BrowserWindow | null = null;
let ignoreQuickAskBlurUntil = 0;
let quickAskPinned = false;

/** HermesPet QuickAskWindow — screen center, upper third (visibleFrame * 0.30). */
function quickAskBounds(): Electron.Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  const { width, height } = QUICK_ASK_SIZE;
  const topY = workArea.y + workArea.height * 0.3;
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(topY),
    width,
    height,
  };
}

function preloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function rendererUrl(isDev: boolean, devUrl: string | undefined, shell: string): string {
  if (isDev && devUrl !== undefined && devUrl.length > 0) {
    const sep = devUrl.includes('?') ? '&' : '?';
    return `${devUrl}${sep}shell=${shell}`;
  }
  const file = path.join(__dirname, '../renderer/index.html');
  return `file://${file}?shell=${shell}`;
}

async function ensureQuickAskWindow(isDev: boolean, devUrl: string | undefined): Promise<BrowserWindow> {
  if (quickAskWindow !== null && !quickAskWindow.isDestroyed()) {
    return quickAskWindow;
  }

  const win = new BrowserWindow({
    ...quickAskBounds(),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    roundedCorners: true,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await win.loadURL(rendererUrl(isDev, devUrl, 'quick-ask'));
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, QUICK_ASK_ALWAYS_ON_TOP_LEVEL);

  win.on('blur', () => {
    if (Date.now() < ignoreQuickAskBlurUntil) return;
    if (quickAskPinned) return;
    hideQuickAskWindow();
  });

  win.on('closed', () => {
    if (quickAskWindow === win) quickAskWindow = null;
  });

  quickAskWindow = win;
  return win;
}

export function hideQuickAskWindow(): void {
  const win = quickAskWindow;
  if (win !== null && !win.isDestroyed()) {
    quickAskPinned = false;
    win.hide();
  }
}

export async function showQuickAskOverlay(options: {
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
  readonly contextText: string;
}): Promise<void> {
  const win = await ensureQuickAskWindow(options.isDev, options.devUrl);
  if (win.isVisible() && !quickAskPinned) {
    hideQuickAskWindow();
    return;
  }
  win.setBounds(quickAskBounds(), false);
  ignoreQuickAskBlurUntil = Date.now() + 200;
  quickAskPinned = false;
  if (!win.isVisible()) {
    win.show();
  }
  win.focus();
  win.webContents.send('quick-ask:open', { contextText: options.contextText });
}

export function registerQuickAskOverlayIpc(runtime: {
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
}): void {
  ipcMain.on('desktop:open-quick-ask', () => {
    const selectedText = clipboard.readText().trim();
    const contextText =
      selectedText.length > 0 && selectedText.length < 8000 ? selectedText : '';
    void showQuickAskOverlay({
      isDev: runtime.isDev,
      devUrl: runtime.devUrl,
      contextText,
    });
  });

  ipcMain.on('desktop:quick-ask-set-pinned', (_event, pinned: boolean) => {
    quickAskPinned = pinned === true;
  });
}

export function registerDesktopWindowIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.on('desktop:close-quick-ask', () => {
    hideQuickAskWindow();
  });

  ipcMain.on('desktop:show-main', () => {
    hideQuickAskWindow();
    const main = getMainWindow();
    if (main === null) return;
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
  });

  ipcMain.on('desktop:quick-ask-submit', (_event, payload: QuickAskSubmitPayload) => {
    hideQuickAskWindow();
    const main = getMainWindow();
    if (main === null) return;
    applyMainWindowLayout(main, 'studio');
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    main.webContents.send('desktop:open-mode', { mode: 'studio' });
    main.webContents.send('quick-ask:submit', payload);
  });

  ipcMain.on('desktop:set-window-mode', (_event, mode: WindowAppMode) => {
    const main = getMainWindow();
    if (main === null || main.isDestroyed()) return;
    applyMainWindowLayout(main, mode);
  });

  ipcMain.on('desktop:open-mode', (_event, payload: { mode?: WindowAppMode }) => {
    const main = getMainWindow();
    if (main === null || main.isDestroyed()) return;
    const mode = payload?.mode === 'assistant' ? 'assistant' : 'studio';
    applyMainWindowLayout(main, mode);
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    main.webContents.send('desktop:open-mode', { mode });
  });

  ipcMain.on('desktop:open-studio-nav', (_event, payload: { nav?: string }) => {
    const main = getMainWindow();
    if (main === null || main.isDestroyed()) return;
    applyMainWindowLayout(main, 'studio');
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    main.webContents.send('desktop:open-studio-nav', {
      nav: typeof payload?.nav === 'string' ? payload.nav : 'dashboard',
    });
  });
}
