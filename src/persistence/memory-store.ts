/**
 * In-memory {@link PersistenceStore} for unit tests and web dev fallback.
 */

import type {
  ActivityEvent,
  SessionId,
  SwarmSession,
  WakeupJob,
  WakeupJobId,
  WorkItem,
  WorkItemId,
} from '../shared/types';
import { deserializeSession, serializeSession } from './codec';
import type {
  CreateWakeupJobInput,
  CreateWorkItemInput,
  PersistenceStore,
  PersistenceStoreFactoryOptions,
  WakeupJobPatch,
  WorkItemPatch,
} from './store';

export function createMemoryPersistenceStore(
  options: PersistenceStoreFactoryOptions = {},
): PersistenceStore {
  const now = options.now ?? (() => Date.now());
  const idGenerator =
    options.idGenerator ??
    (() => {
      const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
      if (c?.randomUUID) return c.randomUUID();
      return `mem-${Math.random().toString(36).slice(2, 12)}`;
    });

  const sessions = new Map<SessionId, string>();
  const workItems = new Map<WorkItemId, WorkItem>();
  const wakeupJobs = new Map<WakeupJobId, WakeupJob>();
  const activities: ActivityEvent[] = [];
  let migrated = false;

  return {
    async migrate() {
      migrated = true;
    },

    async saveSession(session) {
      if (!migrated) await this.migrate();
      sessions.set(session.id, serializeSession(session));
    },

    async loadSessions() {
      if (!migrated) await this.migrate();
      return [...sessions.values()].map((raw) => deserializeSession(raw));
    },

    async deleteSession(sessionId) {
      if (!migrated) await this.migrate();
      sessions.delete(sessionId);
    },

    async createWorkItem(input) {
      if (!migrated) await this.migrate();
      const ts = now();
      const item: WorkItem = {
        id: idGenerator(),
        title: input.title,
        status: input.status ?? 'todo',
        sessionId: input.sessionId,
        assigneeAgent: input.assigneeAgent,
        projectKey: input.projectKey,
        createdAt: ts,
        updatedAt: ts,
      };
      workItems.set(item.id, item);
      return item;
    },

    async updateWorkItem(id, patch) {
      if (!migrated) await this.migrate();
      const existing = workItems.get(id);
      if (existing === undefined) {
        throw new Error(`work item not found: ${id}`);
      }
      const updated: WorkItem = {
        ...existing,
        ...patch,
        updatedAt: now(),
      };
      workItems.set(id, updated);
      return updated;
    },

    async getWorkItem(id) {
      if (!migrated) await this.migrate();
      return workItems.get(id);
    },

    async getWorkItemBySessionId(sessionId) {
      if (!migrated) await this.migrate();
      for (const item of workItems.values()) {
        if (item.sessionId === sessionId) return item;
      }
      return undefined;
    },

    async listWorkItems() {
      if (!migrated) await this.migrate();
      return [...workItems.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async appendActivity(event) {
      if (!migrated) await this.migrate();
      activities.unshift(event);
    },

    async listActivities(limit) {
      if (!migrated) await this.migrate();
      return activities.slice(0, limit);
    },

    async createWakeupJob(input) {
      if (!migrated) await this.migrate();
      const ts = now();
      const job: WakeupJob = {
        id: idGenerator(),
        kind: input.kind,
        agentName: input.agentName,
        intervalMs: input.intervalMs,
        nextRunAt: input.nextRunAt ?? ts + input.intervalMs,
        enabled: input.enabled ?? true,
        title: input.title,
        createdAt: ts,
        updatedAt: ts,
      };
      wakeupJobs.set(job.id, job);
      return job;
    },

    async updateWakeupJob(id, patch) {
      if (!migrated) await this.migrate();
      const existing = wakeupJobs.get(id);
      if (existing === undefined) throw new Error(`wakeup job not found: ${id}`);
      const updated: WakeupJob = { ...existing, ...patch, updatedAt: now() };
      wakeupJobs.set(id, updated);
      return updated;
    },

    async deleteWakeupJob(id) {
      if (!migrated) await this.migrate();
      wakeupJobs.delete(id);
    },

    async listWakeupJobs() {
      if (!migrated) await this.migrate();
      return [...wakeupJobs.values()].sort((a, b) => a.nextRunAt - b.nextRunAt);
    },

    async listDueWakeupJobs(at) {
      if (!migrated) await this.migrate();
      return [...wakeupJobs.values()]
        .filter((j) => j.enabled && j.nextRunAt <= at)
        .sort((a, b) => a.nextRunAt - b.nextRunAt);
    },

    async rescheduleWakeupJob(id, nextRunAt) {
      await this.updateWakeupJob(id, { nextRunAt });
    },

    async flush() {
      /* no-op */
    },
  };
}
