/**
 * Main-process persistence service + IPC handlers.
 */

import { app, ipcMain } from 'electron';
import path from 'node:path';
import {
  createSqlJsPersistenceStore,
  type PersistenceStore,
} from '../persistence';

let storePromise: Promise<PersistenceStore> | null = null;

async function getStore(): Promise<PersistenceStore> {
  if (storePromise === null) {
    const dbPath = path.join(app.getPath('userData'), 'asf.db');
    storePromise = createSqlJsPersistenceStore({ dbPath }).then(async (store) => {
      await store.migrate();
      return store;
    });
  }
  return storePromise;
}

export function registerPersistenceIpc(): void {
  ipcMain.handle('persistence:migrate', async () => {
    await (await getStore()).migrate();
  });

  ipcMain.handle('persistence:loadSessions', async () => {
    return (await getStore()).loadSessions();
  });

  ipcMain.handle('persistence:saveSession', async (_e, session) => {
    await (await getStore()).saveSession(session);
  });

  ipcMain.handle('persistence:deleteSession', async (_e, sessionId: string) => {
    await (await getStore()).deleteSession(sessionId);
  });

  ipcMain.handle('persistence:listWorkItems', async () => {
    return (await getStore()).listWorkItems();
  });

  ipcMain.handle('persistence:createWorkItem', async (_e, input) => {
    return (await getStore()).createWorkItem(input);
  });

  ipcMain.handle('persistence:updateWorkItem', async (_e, id: string, patch) => {
    return (await getStore()).updateWorkItem(id, patch);
  });

  ipcMain.handle('persistence:getWorkItem', async (_e, id: string) => {
    return (await getStore()).getWorkItem(id);
  });

  ipcMain.handle('persistence:getWorkItemBySessionId', async (_e, sessionId: string) => {
    return (await getStore()).getWorkItemBySessionId(sessionId);
  });

  ipcMain.handle('persistence:appendActivity', async (_e, event) => {
    await (await getStore()).appendActivity(event);
  });

  ipcMain.handle('persistence:listActivities', async (_e, limit: number) => {
    return (await getStore()).listActivities(limit);
  });

  ipcMain.handle('persistence:flush', async () => {
    await (await getStore()).flush();
  });

  ipcMain.handle('persistence:createWakeupJob', async (_e, input) => {
    return (await getStore()).createWakeupJob(input);
  });

  ipcMain.handle('persistence:updateWakeupJob', async (_e, id: string, patch) => {
    return (await getStore()).updateWakeupJob(id, patch);
  });

  ipcMain.handle('persistence:deleteWakeupJob', async (_e, id: string) => {
    await (await getStore()).deleteWakeupJob(id);
  });

  ipcMain.handle('persistence:listWakeupJobs', async () => {
    return (await getStore()).listWakeupJobs();
  });

  ipcMain.handle('persistence:listDueWakeupJobs', async (_e, at: number) => {
    return (await getStore()).listDueWakeupJobs(at);
  });

  ipcMain.handle('persistence:rescheduleWakeupJob', async (_e, id: string, nextRunAt: number) => {
    await (await getStore()).rescheduleWakeupJob(id, nextRunAt);
  });
}
