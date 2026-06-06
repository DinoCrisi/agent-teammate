/**
 * Persistence port — WorkItem CRUD, session snapshots, activity log.
 *
 * Implemented by {@link createMemoryPersistenceStore} (tests / web fallback)
 * and {@link createSqlJsPersistenceStore} (Electron main, sql.js on disk).
 */

import type {
  ActivityEvent,
  AgentName,
  SessionId,
  SwarmSession,
  WorkItem,
  WorkItemId,
  WorkItemStatus,
  WakeupJob,
  WakeupJobId,
  WakeupJobKind,
} from '../shared/types';

export interface CreateWorkItemInput {
  readonly title: string;
  readonly sessionId?: SessionId;
  readonly status?: WorkItemStatus;
  readonly assigneeAgent?: AgentName;
  readonly projectKey?: string;
}

export interface WorkItemPatch {
  readonly title?: string;
  readonly status?: WorkItemStatus;
  readonly sessionId?: SessionId;
  readonly assigneeAgent?: AgentName;
  readonly projectKey?: string;
}

export interface CreateWakeupJobInput {
  readonly kind: WakeupJobKind;
  readonly agentName: AgentName;
  readonly intervalMs: number;
  readonly enabled?: boolean;
  readonly title?: string;
  readonly nextRunAt?: number;
}

export interface WakeupJobPatch {
  readonly kind?: WakeupJobKind;
  readonly agentName?: AgentName;
  readonly intervalMs?: number;
  readonly nextRunAt?: number;
  readonly enabled?: boolean;
  readonly title?: string;
}

export interface PersistenceStore {
  migrate(): Promise<void>;
  saveSession(session: SwarmSession): Promise<void>;
  loadSessions(): Promise<SwarmSession[]>;
  deleteSession(sessionId: SessionId): Promise<void>;
  createWorkItem(input: CreateWorkItemInput): Promise<WorkItem>;
  updateWorkItem(id: WorkItemId, patch: WorkItemPatch): Promise<WorkItem>;
  getWorkItem(id: WorkItemId): Promise<WorkItem | undefined>;
  getWorkItemBySessionId(sessionId: SessionId): Promise<WorkItem | undefined>;
  listWorkItems(): Promise<WorkItem[]>;
  appendActivity(event: ActivityEvent): Promise<void>;
  listActivities(limit: number): Promise<ActivityEvent[]>;
  /** Persist pending writes (no-op for in-memory stores). */
  flush(): Promise<void>;
  createWakeupJob(input: CreateWakeupJobInput): Promise<WakeupJob>;
  updateWakeupJob(id: WakeupJobId, patch: WakeupJobPatch): Promise<WakeupJob>;
  deleteWakeupJob(id: WakeupJobId): Promise<void>;
  listWakeupJobs(): Promise<WakeupJob[]>;
  listDueWakeupJobs(now: number): Promise<WakeupJob[]>;
  rescheduleWakeupJob(id: WakeupJobId, nextRunAt: number): Promise<void>;
}

export interface PersistenceStoreFactoryOptions {
  readonly now?: () => number;
  readonly idGenerator?: () => string;
}
