/**
 * IPC for desktop pin cards.
 */

import { BrowserWindow, ipcMain, type BrowserWindow as BrowserWindowType } from 'electron';
import {
  addPin,
  bootstrapPinStore,
  getPinSnapshot,
  removePin,
  setPinBroadcaster,
} from './pin-store';
import { getPinById, openPinInChat } from './pin-window-manager';

type WindowGetter = () => BrowserWindowType | null;

let getters: readonly WindowGetter[] = [];

function broadcastPins(): void {
  const snap = getPinSnapshot();
  for (const get of getters) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('pin:state', snap);
  }
}

export function registerPinIpc(options: {
  readonly main: WindowGetter;
  readonly island: WindowGetter;
  readonly chat: WindowGetter;
}): void {
  getters = [options.main, options.island, options.chat];
  bootstrapPinStore();
  setPinBroadcaster(() => broadcastPins());

  ipcMain.handle('pin:getState', () => getPinSnapshot());
  ipcMain.handle(
    'pin:add',
    (
      _e,
      input: {
        content: string;
        modeLabel?: string;
        title?: string;
        sourceMessageId?: string;
      },
    ) => addPin(input),
  );
  ipcMain.handle('pin:remove', (_e, pinId: string) => {
    removePin(pinId);
    return getPinSnapshot();
  });
  ipcMain.handle('pin:getById', (_e, pinId: string) => getPinById(pinId));
  ipcMain.on('pin:openInChat', (_e, content: string) => {
    if (typeof content === 'string' && content.length > 0) openPinInChat(content);
  });
  ipcMain.on('pin:closeWindow', () => {
    const win = BrowserWindow.getFocusedWindow();
    win?.close();
  });
}
