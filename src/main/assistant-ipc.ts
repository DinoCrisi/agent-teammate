/**
 * IPC bridge for assistant-store — broadcasts state to island, chat, and studio windows.
 */

import { ipcMain, type BrowserWindow } from 'electron';
import {
  appendMessage,
  createThread,
  getAssistantState,
  getThreadBySlot,
  patchMessage,
  patchThread,
  setActiveSlot,
  setThreadStatus,
  subscribeAssistantStore,
} from './assistant-store';
import type { AssistantStoreState, PatchAssistantMessageInput } from '../shared/assistant-types';
import type { AssistantRuntimeSnapshot } from '../shared/assistant-runtime-types';
import {
  getAssistantRuntimeSnapshot,
  setAssistantRuntimeBroadcaster,
} from './assistant-runtime';

type WindowGetter = () => BrowserWindow | null;

let getters: {
  readonly main: WindowGetter;
  readonly island: WindowGetter;
  readonly chat: WindowGetter;
  readonly openChat: () => void;
} | null = null;

function broadcastState(state: AssistantStoreState): void {
  if (getters === null) return;
  for (const get of [getters.main, getters.island, getters.chat]) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('assistant:state', state);
  }
}

function broadcastRuntime(snapshot: AssistantRuntimeSnapshot): void {
  if (getters === null) return;
  for (const get of [getters.main, getters.island, getters.chat]) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('assistant:runtime', snapshot);
  }
}

export function registerAssistantIpc(options: {
  readonly main: WindowGetter;
  readonly island: WindowGetter;
  readonly chat: WindowGetter;
  readonly openChat: () => void;
}): void {
  getters = options;

  setAssistantRuntimeBroadcaster(broadcastRuntime);
  subscribeAssistantStore(broadcastState);

  ipcMain.handle('assistant:getRuntime', () => getAssistantRuntimeSnapshot());

  ipcMain.handle('assistant:getState', () => getAssistantState());

  ipcMain.handle('assistant:setActiveSlot', (_e, slot: number) => setActiveSlot(slot));

  ipcMain.handle('assistant:getThreadBySlot', (_e, slot: number) => getThreadBySlot(slot));

  ipcMain.handle('assistant:createThread', (_e, input) => createThread(input));

  ipcMain.handle('assistant:appendMessage', (_e, input) => appendMessage(input));

  ipcMain.handle('assistant:patchMessage', (_e, input: PatchAssistantMessageInput) =>
    patchMessage(input),
  );

  ipcMain.handle('assistant:patchThread', (_e, threadId: string, patch) =>
    patchThread(threadId, patch),
  );

  ipcMain.handle('assistant:setThreadStatus', (_e, threadId: string, status) =>
    setThreadStatus(threadId, status),
  );

  ipcMain.on('island:request-expand', () => {
    options.openChat();
  });
}
