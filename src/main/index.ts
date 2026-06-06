import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { registerCliAgentIpc } from './cli-agents';
import { registerRuntimeIpc, refreshLocalRuntimes } from './runtime-service';
import { registerPersistenceIpc } from './persistence-service';
import { setupTrayAndQuickAsk, teardownTrayAndShortcuts } from './desktop-shell';
import { registerDesktopWindowIpc, registerQuickAskOverlayIpc } from './quick-ask-window';
import { registerAssistantIpc } from './assistant-ipc';
import { registerPermissionIpc } from './permission-ipc';
import { registerResponseSummaryIpc } from './response-summary-ipc';
import { registerScreenCaptureIpc } from './screen-capture';
import { registerOpenCodeIpc } from './opencode-ipc';
import { startOpenCodeServer, stopOpenCodeServer } from './opencode-server';
import { registerPinIpc } from './pin-ipc';
import { registerHermesSettingsIpc } from './hermes-settings-ipc';
import { stopPermissionHookServer } from './permission-hook-server';
import {
  getIslandWindow,
  isSystemIslandVisible,
  registerIslandWindowIpc,
  showSystemIsland,
} from './island-window';
import {
  getChatWindow,
  markChatWindowQuitting,
  registerChatWindowIpc,
  toggleChatWindow,
} from './chat-window';
import { applyMainWindowLayout, STUDIO_WINDOW } from './window-layout';
import { focusMainWindow } from './desktop-shell';

const isDev = !app.isPackaged;

/** Dev: isolate userData so parallel Electron runs don't fight over GPU/cache locks. */
if (isDev) {
  app.setPath('userData', path.join(app.getPath('appData'), 'agent-swarm-framework-dev'));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

async function createWindow(options?: { readonly showOnReady?: boolean }): Promise<BrowserWindow> {
  const showOnReady = options?.showOnReady ?? false;
  const win = new BrowserWindow({
    width: STUDIO_WINDOW.width,
    height: STUDIO_WINDOW.height,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#f7f5f2',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    await win.loadURL(process.env.VITE_DEV_SERVER_URL);
    if (process.env.ASF_DEVTOOLS === '1') {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  applyMainWindowLayout(win, 'studio');

  win.once('ready-to-show', () => {
    if (showOnReady) win.show();
  });

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    focusMainWindow();
    void showSystemIsland({
      isDev,
      devUrl: process.env.VITE_DEV_SERVER_URL,
      force: true,
    });
  });

  app.whenReady().then(() => {
  registerCliAgentIpc();
  registerRuntimeIpc();
  registerPersistenceIpc();
  registerDesktopWindowIpc(() => mainWindow);
  registerQuickAskOverlayIpc({
    isDev,
    devUrl: process.env.VITE_DEV_SERVER_URL,
  });
  registerIslandWindowIpc();
  registerChatWindowIpc({
    isDev,
    devUrl: process.env.VITE_DEV_SERVER_URL,
  });
  registerAssistantIpc({
    main: () => mainWindow,
    island: getIslandWindow,
    chat: getChatWindow,
    openChat: () => {
      void toggleChatWindow({
        isDev,
        devUrl: process.env.VITE_DEV_SERVER_URL,
      });
    },
  });
  registerPermissionIpc({
    main: () => mainWindow,
    island: getIslandWindow,
    chat: getChatWindow,
  });
  registerOpenCodeIpc();
  registerHermesSettingsIpc();
  registerPinIpc({
    main: () => mainWindow,
    island: getIslandWindow,
    chat: getChatWindow,
  });
  void import('./pin-window-manager').then(({ setPinWindowRuntime }) => {
    setPinWindowRuntime({
      isDev,
      devUrl: process.env.VITE_DEV_SERVER_URL,
      openChat: (content) => {
        void import('./chat-window').then(({ openAssistantChat }) =>
          openAssistantChat({
            contextText: content,
            isDev,
            devUrl: process.env.VITE_DEV_SERVER_URL,
          }),
        );
      },
    });
  });
  registerResponseSummaryIpc({
    main: () => mainWindow,
    island: getIslandWindow,
    chat: getChatWindow,
  });
  registerScreenCaptureIpc({
    island: getIslandWindow,
    openChat: (payload) => {
      void import('./chat-window').then(({ openAssistantChat }) =>
        openAssistantChat({
          contextText: payload.attachNote,
          screenshotPath: payload.tempPath,
          screenshotWidth: payload.width,
          screenshotHeight: payload.height,
          ocrText: payload.ocrText,
          isDev,
          devUrl: process.env.VITE_DEV_SERVER_URL,
        }),
      );
    },
  });
  refreshLocalRuntimes();
  void (async () => {
    await createWindow({ showOnReady: isDev });
    setupTrayAndQuickAsk(() => mainWindow, {
      viteDevServerUrl: process.env.VITE_DEV_SERVER_URL,
    });
    await showSystemIsland({
      isDev,
      devUrl: process.env.VITE_DEV_SERVER_URL,
    });
    // Dev: Vite may re-optimize deps on first Electron load — reload island once settled.
    if (isDev) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 2000);
      });
      const island = getIslandWindow();
      if (island !== null && !island.isDestroyed()) {
        await island.webContents.reload();
        await showSystemIsland({
          isDev,
          devUrl: process.env.VITE_DEV_SERVER_URL,
          force: true,
        });
      }
    }
    // Fallback: if island still invisible, at least show Studio so dev isn't a blank desktop.
    if (!isSystemIslandVisible() && mainWindow !== null && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    void startOpenCodeServer();
  })();
  });

  app.on('window-all-closed', () => {
    // Companion mode: keep running in tray with the island window.
  });

  app.on('before-quit', () => {
    isQuitting = true;
    markChatWindowQuitting();
    stopPermissionHookServer();
    stopOpenCodeServer();
    void import('./pin-window-manager').then(({ closeAllPinWindows }) => closeAllPinWindows());
  });

  app.on('will-quit', () => {
    teardownTrayAndShortcuts();
  });

  app.on('activate', () => {
    if (mainWindow === null) {
      void createWindow({ showOnReady: true });
    } else {
      mainWindow.show();
    }
  });
}
