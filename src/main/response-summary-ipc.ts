/**
 * IPC for response summary island card.
 */

import { clipboard, ipcMain, type BrowserWindow } from 'electron';
import {
  dismissResponseSummary,
  getResponseSummarySnapshot,
  markResponseSummaryCopied,
  pauseResponseSummaryDismiss,
  resumeResponseSummaryDismiss,
  setResponseSummaryBroadcaster,
} from './response-summary-store';

type WindowGetter = () => BrowserWindow | null;

let getters: readonly WindowGetter[] = [];

function broadcast(): void {
  const snap = getResponseSummarySnapshot();
  for (const get of getters) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('response-summary:state', snap);
  }
}

export function registerResponseSummaryIpc(options: {
  readonly main: WindowGetter;
  readonly island: WindowGetter;
  readonly chat: WindowGetter;
}): void {
  getters = [options.main, options.island, options.chat];
  setResponseSummaryBroadcaster(() => broadcast());

  ipcMain.handle('response-summary:getState', () => getResponseSummarySnapshot());

  ipcMain.handle('response-summary:dismiss', () => {
    dismissResponseSummary('user');
    return getResponseSummarySnapshot();
  });

  ipcMain.handle('response-summary:copy', () => {
    const snap = getResponseSummarySnapshot();
    if (snap.summary !== null) {
      clipboard.writeText(snap.summary.fullContent);
      markResponseSummaryCopied();
    }
    return getResponseSummarySnapshot();
  });

  ipcMain.on('response-summary:hover', (_e, hovering: boolean) => {
    if (hovering === true) pauseResponseSummaryDismiss();
    else resumeResponseSummaryDismiss();
  });
}
