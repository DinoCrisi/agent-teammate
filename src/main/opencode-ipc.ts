/**
 * IPC for OpenCode gateway status and lifecycle.
 */

import { ipcMain } from 'electron';
import {
  getOpenCodeServerState,
  startOpenCodeServer,
  stopOpenCodeServer,
  type OpenCodeServerState,
} from './opencode-server';

export function registerOpenCodeIpc(): void {
  ipcMain.handle('opencode:getState', (): OpenCodeServerState => getOpenCodeServerState());
  ipcMain.handle('opencode:start', async (): Promise<OpenCodeServerState> => startOpenCodeServer());
  ipcMain.handle('opencode:stop', (): OpenCodeServerState => {
    stopOpenCodeServer();
    return getOpenCodeServerState();
  });
  ipcMain.handle('opencode:restart', async (): Promise<OpenCodeServerState> => {
    stopOpenCodeServer();
    return startOpenCodeServer();
  });
}
