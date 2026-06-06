/**
 * IPC for permission UI, question cards, and connection status.
 */

import { ipcMain, type BrowserWindow } from 'electron';
import type { PermissionDecision } from '../shared/permission-types';
import type { QuestionRequest } from '../shared/permission-types';
import { checkConnection, getConnectionSnapshot, setConnectionBroadcaster, setConnectionWindowGetters } from './connection-service';
import {
  isPermissionUiEnabled,
  loadHermesPreferences,
  saveHermesPreferences,
} from './hermes-preferences';
import { syncPermissionHookServer } from './permission-hook-server';
import {
  answerQuestion,
  dismissOpencodePermission,
  dismissQuestion,
  getPermissionUiSnapshot,
  notifyPermissionPrefsChanged,
  resolvePermissionDecision,
  setPermissionUiBroadcaster,
  showQuestionRequest,
} from './permission-store';

type WindowGetter = () => BrowserWindow | null;

let getters: readonly WindowGetter[] = [];

function broadcastPermissionUi(): void {
  const snap = getPermissionUiSnapshot();
  for (const get of getters) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('permission:state', snap);
  }
}

export function registerPermissionIpc(options: {
  readonly main: WindowGetter;
  readonly island: WindowGetter;
  readonly chat: WindowGetter;
}): void {
  getters = [options.main, options.island, options.chat];
  setConnectionWindowGetters(getters);

  setPermissionUiBroadcaster(() => broadcastPermissionUi());
  setConnectionBroadcaster((snap) => {
    for (const get of getters) {
      const win = get();
      if (win === null || win.isDestroyed()) continue;
      win.webContents.send('connection:status', snap);
    }
  });

  void syncPermissionHookServer(isPermissionUiEnabled());
  checkConnection();

  ipcMain.handle('permission:getState', () => getPermissionUiSnapshot());
  ipcMain.handle('permission:getPrefs', () => loadHermesPreferences());
  ipcMain.handle('connection:getStatus', () => getConnectionSnapshot());
  ipcMain.handle('connection:check', (_e, cliId?: string) => {
    if (typeof cliId === 'string' && cliId.length > 0) {
      return checkConnection(cliId as import('./cli-agents').CliAgentId);
    }
    return checkConnection();
  });

  ipcMain.handle(
    'permission:setEnabled',
    async (_e, enabled: boolean) => {
      saveHermesPreferences({ permissionUiEnabled: enabled === true });
      await syncPermissionHookServer(enabled === true);
      notifyPermissionPrefsChanged();
      return getPermissionUiSnapshot();
    },
  );

  ipcMain.handle(
    'permission:decide',
    (_e, requestId: string, decision: PermissionDecision) => {
      const snap = getPermissionUiSnapshot();
      if (snap.permission?.source === 'opencode') {
        void import('./opencode-events').then(({ replyOpenCodePermission }) =>
          replyOpenCodePermission(requestId, decision),
        );
        dismissOpencodePermission(requestId);
        return getPermissionUiSnapshot();
      }
      resolvePermissionDecision(requestId, decision);
      return getPermissionUiSnapshot();
    },
  );

  ipcMain.handle('permission:answerQuestion', (_e, requestId: string, answers: string[][] ) => {
    const snap = getPermissionUiSnapshot();
    if (snap.question?.source === 'opencode') {
      void import('./opencode-events').then(({ replyOpenCodeQuestion }) =>
        replyOpenCodeQuestion(requestId, answers),
      );
      dismissOpencodePermission(requestId);
      return getPermissionUiSnapshot();
    }
    answerQuestion(requestId, answers);
    return getPermissionUiSnapshot();
  });

  ipcMain.handle('permission:rejectQuestion', (_e, requestId: string) => {
    const snap = getPermissionUiSnapshot();
    if (snap.question?.source === 'opencode') {
      void import('./opencode-events').then(({ rejectOpenCodeQuestion }) =>
        rejectOpenCodeQuestion(requestId),
      );
      dismissOpencodePermission(requestId);
      return getPermissionUiSnapshot();
    }
    dismissQuestion(requestId);
    return getPermissionUiSnapshot();
  });

  ipcMain.handle('permission:showQuestion', (_e, request: QuestionRequest) => {
    showQuestionRequest(request);
    return getPermissionUiSnapshot();
  });
}
