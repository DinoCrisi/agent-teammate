/**
 * HermesPet-style system Dynamic Island — always-on-top pill at screen top center.
 */

import { BrowserWindow, ipcMain, Menu, screen } from 'electron';
import path from 'node:path';
import { ISLAND_ALWAYS_ON_TOP_LEVEL } from './window-levels';

let islandWindow: BrowserWindow | null = null;
let islandDismissedByUser = false;

const COLLAPSED = { width: 320, height: 52 };

function preloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function rendererUrl(isDev: boolean, devUrl: string | undefined): string {
  if (isDev && devUrl !== undefined && devUrl.length > 0) {
    const sep = devUrl.includes('?') ? '&' : '?';
    return `${devUrl}${sep}shell=island`;
  }
  const file = path.join(__dirname, '../renderer/index.html');
  return `file://${file}?shell=island`;
}

function centerIslandBounds(size: { readonly width: number; readonly height: number }): Electron.Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: Math.round(workArea.x + (workArea.width - size.width) / 2),
    y: workArea.y + 8,
    width: size.width,
    height: size.height,
  };
}

async function ensureIslandWindow(isDev: boolean, devUrl: string | undefined): Promise<BrowserWindow> {
  if (islandWindow !== null && !islandWindow.isDestroyed()) {
    return islandWindow;
  }

  const win = new BrowserWindow({
    ...centerIslandBounds(COLLAPSED),
    frame: false,
    transparent: process.platform !== 'win32',
    alwaysOnTop: true,
    skipTaskbar: process.platform !== 'win32',
    show: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    hasShadow: process.platform === 'win32',
    backgroundColor: process.platform === 'win32' ? '#1c1c22' : '#00000000',
    roundedCorners: process.platform === 'darwin',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await win.loadURL(rendererUrl(isDev, devUrl));
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, ISLAND_ALWAYS_ON_TOP_LEVEL);

  win.on('closed', () => {
    if (islandWindow === win) islandWindow = null;
  });

  islandWindow = win;
  return win;
}

export function getIslandWindow(): BrowserWindow | null {
  const win = islandWindow;
  if (win === null || win.isDestroyed()) return null;
  return win;
}

export function hideSystemIsland(): void {
  const win = islandWindow;
  if (win !== null && !win.isDestroyed()) {
    win.hide();
  }
}

/** User chose「关闭灵动岛」— hide until tray/shortcut restores it. */
export function dismissSystemIsland(): void {
  islandDismissedByUser = true;
  hideSystemIsland();
}

export function isSystemIslandVisible(): boolean {
  const win = getIslandWindow();
  return win !== null && win.isVisible();
}

export async function showSystemIsland(options: {
  readonly isDev: boolean;
  readonly devUrl: string | undefined;
  readonly force?: boolean;
}): Promise<void> {
  if (islandDismissedByUser && options.force !== true) return;
  const win = await ensureIslandWindow(options.isDev, options.devUrl);
  await new Promise<void>((resolve) => {
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', () => resolve());
    } else {
      resolve();
    }
  });
  if (!win.isVisible()) {
    // Windows: showInactive() can leave a transparent frameless window invisible.
    if (process.platform === 'win32') {
      win.show();
    } else {
      win.showInactive();
    }
  }
  win.setAlwaysOnTop(true, ISLAND_ALWAYS_ON_TOP_LEVEL);
  islandDismissedByUser = false;
}

export function registerIslandWindowIpc(): void {
  ipcMain.on('desktop:island-resize', (_event, size: { width?: number; height?: number }) => {
    const win = islandWindow;
    if (win === null || win.isDestroyed()) return;
    const width = typeof size?.width === 'number' ? size.width : COLLAPSED.width;
    const height = typeof size?.height === 'number' ? size.height : COLLAPSED.height;
    const clamped = {
      width: Math.min(520, Math.max(240, width)),
      height: Math.min(680, Math.max(36, height)),
    };
    const bounds = win.getBounds();
    const deltaW = clamped.width - bounds.width;
    // Anchor top edge — panel grows downward like HermesPet chat, pill stays at top.
    win.setBounds(
      {
        x: Math.round(bounds.x - deltaW / 2),
        y: bounds.y,
        width: clamped.width,
        height: clamped.height,
      },
      false,
    );
  });

  ipcMain.on('island:context-menu', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const menu = Menu.buildFromTemplate([
      {
        label: '关闭灵动岛',
        click: () => {
          dismissSystemIsland();
        },
      },
    ]);
    menu.popup({ window: win ?? undefined });
  });

  ipcMain.on('island:show', () => {
    islandDismissedByUser = false;
    const win = getIslandWindow();
    if (win !== null && !win.isDestroyed()) {
      if (process.platform === 'win32') {
        win.show();
      } else {
        win.showInactive();
      }
    }
  });
}

export { COLLAPSED as ISLAND_COLLAPSED };
