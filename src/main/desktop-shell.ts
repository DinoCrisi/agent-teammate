/**
 * System tray, global hotkeys, and desktop notifications.
 */

import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  Menu,
  nativeImage,
  Notification,
  Tray,
} from 'electron';
import { openAssistantChat, hideChatWindow, toggleChatWindow } from './chat-window';
import { getIslandWindow, hideSystemIsland, showSystemIsland } from './island-window';
import { hideQuickAskWindow, showQuickAskOverlay } from './quick-ask-window';
import { registerGlobalHotkeys, type GlobalHotkeyHandlers } from './global-hotkeys';
import { triggerScreenshotAttach } from './screen-capture';

export interface QuickAskSubmitPayload {
  readonly target: string;
  readonly text: string;
}

let tray: Tray | null = null;
let mainWindowGetter: (() => BrowserWindow | null) | null = null;

function desktopRuntime(): { readonly isDev: boolean; readonly devUrl: string | undefined } {
  return {
    isDev: !app.isPackaged,
    devUrl: process.env.VITE_DEV_SERVER_URL,
  };
}

function trayIcon(): Electron.NativeImage {
  const w = 16;
  const h = 16;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const inside = dx * dx + dy * dy <= 42;
      const i = (y * w + x) * 4;
      if (inside) {
        buf[i] = 160;
        buf[i + 1] = 120;
        buf[i + 2] = 240;
        buf[i + 3] = 255;
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: w, height: h });
}

export function focusMainWindow(): BrowserWindow | null {
  const win = mainWindowGetter?.() ?? null;
  if (win === null) return null;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return win;
}

function openStudio(): void {
  const win = focusMainWindow();
  if (win === null) return;
  win.webContents.send('desktop:open-mode', { mode: 'studio' });
}

/** HermesPet Quick Ask — Spotlight overlay with optional selection context. */
export function openQuickAsk(): void {
  const selectedText = clipboard.readText().trim();
  const contextText =
    selectedText.length > 0 && selectedText.length < 8000 ? selectedText : '';
  void showQuickAskOverlay({
    ...desktopRuntime(),
    contextText,
  });
}

export interface TaskCompletePayload {
  readonly requestId: string;
  readonly cliId: string;
  readonly cliName: string;
  readonly success: boolean;
  readonly summary: string;
}

export function showTaskCompleteNotification(payload: TaskCompletePayload): void {
  if (!Notification.isSupported()) return;
  const title = payload.success
    ? `${payload.cliName} 已完成`
    : `${payload.cliName} 运行失败`;
  const body =
    payload.summary.length > 0
      ? payload.summary.slice(0, 180)
      : payload.success
        ? '任务已结束，点击查看详情。'
        : '请打开应用查看错误信息。';

  const n = new Notification({
    title,
    body,
    silent: false,
  });
  n.on('click', () => {
    void (async () => {
      const { focusThreadByCliRequestId } = await import('./assistant-store');
      await focusThreadByCliRequestId(payload.requestId);
      await showSystemIsland({ ...desktopRuntime(), force: true });
      const islandWin = getIslandWindow();
      islandWin?.webContents.send('cli:notification-click', {
        requestId: payload.requestId,
        cliId: payload.cliId,
      });
    })();
  });
  n.show();
}

let lastHotkeyHandlers: GlobalHotkeyHandlers | null = null;

export function reloadGlobalHotkeys(): void {
  if (lastHotkeyHandlers === null) return;
  registerGlobalHotkeys(lastHotkeyHandlers);
}

export function setupTrayAndQuickAsk(
  getMainWindow: () => BrowserWindow | null,
  options?: { readonly viteDevServerUrl?: string },
): void {
  mainWindowGetter = getMainWindow;
  const runtime = {
    isDev: !app.isPackaged,
    devUrl: options?.viteDevServerUrl ?? process.env.VITE_DEV_SERVER_URL,
  };

  if (tray === null && process.platform !== 'linux') {
    try {
      tray = new Tray(trayIcon());
      tray.setToolTip('ASF — 点击打开协作工作室');
      const menu = Menu.buildFromTemplate([
        {
          label: '协作工作室',
          click: () => openStudio(),
        },
        {
          label: '显示灵动岛',
          click: () => {
            void showSystemIsland({
              isDev: runtime.isDev,
              devUrl: runtime.devUrl,
              force: true,
            });
          },
        },
        {
          label: '快问浮窗',
          accelerator: 'CommandOrControl+Shift+Space',
          click: () => openQuickAsk(),
        },
        {
          label: '切换聊天窗口',
          accelerator: 'CommandOrControl+Shift+H',
          click: () => {
            void toggleChatWindow(runtime);
          },
        },
        { type: 'separator' },
        {
          label: '退出',
          click: () => {
            app.quit();
          },
        },
      ]);
      tray.setContextMenu(menu);
      tray.on('click', () => openStudio());
    } catch {
      // Tray may fail in some dev environments — non-fatal.
    }
  }

  const handlers = {
    toggleChat: () => {
      void toggleChatWindow(runtime);
    },
    quickAsk: () => openQuickAsk(),
    screenshotAttach: () => triggerScreenshotAttach(),
  };
  lastHotkeyHandlers = handlers;
  registerGlobalHotkeys(handlers);
}

export function teardownTrayAndShortcuts(): void {
  globalShortcut.unregisterAll();
  hideQuickAskWindow();
  hideChatWindow();
  hideSystemIsland();
  if (tray !== null) {
    tray.destroy();
    tray = null;
  }
  mainWindowGetter = null;
}
