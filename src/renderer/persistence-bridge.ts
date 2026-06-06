/**
 * Renderer bridge to main-process persistence IPC, with in-memory fallback.
 */

import { createMemoryPersistenceStore, type PersistenceStore } from '../persistence/browser';
import type {
  ActivityEvent,
  SessionId,
  SwarmSession,
  WorkItem,
  WorkItemId,
  WakeupJob,
  WakeupJobId,
} from '../shared/types';
import type { CreateWorkItemInput, CreateWakeupJobInput, WorkItemPatch, WakeupJobPatch } from '../persistence/browser';

export interface PersistenceBridgeApi {
  migrate(): Promise<void>;
  loadSessions(): Promise<SwarmSession[]>;
  saveSession(session: SwarmSession): Promise<void>;
  deleteSession(sessionId: SessionId): Promise<void>;
  listWorkItems(): Promise<WorkItem[]>;
  createWorkItem(input: CreateWorkItemInput): Promise<WorkItem>;
  updateWorkItem(id: WorkItemId, patch: WorkItemPatch): Promise<WorkItem>;
  getWorkItem(id: WorkItemId): Promise<WorkItem | undefined>;
  getWorkItemBySessionId(sessionId: SessionId): Promise<WorkItem | undefined>;
  appendActivity(event: ActivityEvent): Promise<void>;
  listActivities(limit: number): Promise<ActivityEvent[]>;
  flush(): Promise<void>;
  createWakeupJob(input: CreateWakeupJobInput): Promise<WakeupJob>;
  updateWakeupJob(id: WakeupJobId, patch: WakeupJobPatch): Promise<WakeupJob>;
  deleteWakeupJob(id: WakeupJobId): Promise<void>;
  listWakeupJobs(): Promise<WakeupJob[]>;
  listDueWakeupJobs(at: number): Promise<WakeupJob[]>;
  rescheduleWakeupJob(id: WakeupJobId, nextRunAt: number): Promise<void>;
}

interface AsfWithPersistence {
  persistence: PersistenceBridgeApi;
}

function ipcApi(): PersistenceBridgeApi | null {
  const w = globalThis as unknown as { asf?: AsfWithPersistence };
  return w.asf?.persistence ?? null;
}

function wrapIpc(api: PersistenceBridgeApi): PersistenceStore {
  return {
    migrate: () => api.migrate(),
    loadSessions: () => api.loadSessions(),
    saveSession: (session) => api.saveSession(session),
    deleteSession: (sessionId) => api.deleteSession(sessionId),
    listWorkItems: () => api.listWorkItems(),
    createWorkItem: (input) => api.createWorkItem(input),
    updateWorkItem: (id, patch) => api.updateWorkItem(id, patch),
    getWorkItem: (id) => api.getWorkItem(id),
    getWorkItemBySessionId: (sessionId) => api.getWorkItemBySessionId(sessionId),
    appendActivity: (event) => api.appendActivity(event),
    listActivities: (limit) => api.listActivities(limit),
    flush: () => api.flush(),
    createWakeupJob: (input) => api.createWakeupJob(input),
    updateWakeupJob: (id, patch) => api.updateWakeupJob(id, patch),
    deleteWakeupJob: (id) => api.deleteWakeupJob(id),
    listWakeupJobs: () => api.listWakeupJobs(),
    listDueWakeupJobs: (at) => api.listDueWakeupJobs(at),
    rescheduleWakeupJob: (id, nextRunAt) => api.rescheduleWakeupJob(id, nextRunAt),
  };
}

let fallbackStore: PersistenceStore | null = null;

function fallbackPersistenceStore(): PersistenceStore {
  if (fallbackStore === null) {
    fallbackStore = createMemoryPersistenceStore();
    void fallbackStore.migrate();
  }
  return fallbackStore;
}

export function createRendererPersistenceStore(): PersistenceStore {
  const api = ipcApi();
  if (api !== null) return wrapIpc(api);
  return fallbackPersistenceStore();
}

export function isPersistenceBridgeAvailable(): boolean {
  return ipcApi() !== null;
}
