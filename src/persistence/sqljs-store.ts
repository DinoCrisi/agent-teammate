/**
 * sql.js-backed {@link PersistenceStore} with optional on-disk persistence.
 */

import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type {
  ActivityEvent,
  AgentName,
  SessionId,
  SwarmSession,
  WakeupJob,
  WakeupJobId,
  WakeupJobKind,
  WorkItem,
  WorkItemId,
  WorkItemStatus,
} from '../shared/types';
import { deserializeSession, serializeSession } from './codec';
import { MIGRATION_V1, SCHEMA_VERSION } from './schema';
import type {
  CreateWakeupJobInput,
  CreateWorkItemInput,
  PersistenceStore,
  PersistenceStoreFactoryOptions,
  WakeupJobPatch,
  WorkItemPatch,
} from './store';

export interface SqlJsPersistenceOptions extends PersistenceStoreFactoryOptions {
  /** When set, load/save the database file at this path. */
  readonly dbPath?: string;
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function loadSqlJs(): Promise<SqlJsStatic> {
  if (sqlJsPromise === null) {
    sqlJsPromise = initSqlJs({
      locateFile: (file: string) =>
        path.join(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist', file),
    });
  }
  return sqlJsPromise as Promise<SqlJsStatic>;
}

export async function createSqlJsPersistenceStore(
  options: SqlJsPersistenceOptions = {},
): Promise<PersistenceStore> {
  const SQL = await loadSqlJs();
  const now = options.now ?? (() => Date.now());
  const idGenerator =
    options.idGenerator ??
    (() => {
      const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
      if (c?.randomUUID) return c.randomUUID();
      return `sql-${Math.random().toString(36).slice(2, 12)}`;
    });

  let db: Database;
  const dbPath = options.dbPath;
  if (dbPath !== undefined && fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  function flushToDisk(): void {
    if (dbPath === undefined) return;
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const data = db.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  }

  function scheduleFlush(): void {
    if (dbPath === undefined) return;
    if (flushTimer !== null) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushToDisk();
    }, 250);
  }

  function run(sql: string, params: readonly unknown[] = []): void {
    db.run(sql, params as never);
    scheduleFlush();
  }

  function row<T extends Record<string, unknown>>(sql: string, params: readonly unknown[] = []): T | undefined {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params as never);
      if (!stmt.step()) return undefined;
      return stmt.getAsObject() as T;
    } finally {
      stmt.free();
    }
  }

  function rows<T extends Record<string, unknown>>(sql: string, params: readonly unknown[] = []): T[] {
    const stmt = db.prepare(sql);
    const out: T[] = [];
    try {
      stmt.bind(params as never);
      while (stmt.step()) {
        out.push(stmt.getAsObject() as T);
      }
      return out;
    } finally {
      stmt.free();
    }
  }

  function readWorkItem(rowObj: Record<string, unknown>): WorkItem {
    return {
      id: String(rowObj.id),
      title: String(rowObj.title),
      status: String(rowObj.status) as WorkItemStatus,
      sessionId: rowObj.session_id ? String(rowObj.session_id) : undefined,
      assigneeAgent: rowObj.assignee_agent ? (String(rowObj.assignee_agent) as AgentName) : undefined,
      projectKey: rowObj.project_key ? String(rowObj.project_key) : undefined,
      createdAt: Number(rowObj.created_at),
      updatedAt: Number(rowObj.updated_at),
    };
  }

  function readWakeupJob(rowObj: Record<string, unknown>): WakeupJob {
    return {
      id: String(rowObj.id),
      kind: String(rowObj.kind) as WakeupJobKind,
      agentName: String(rowObj.agent_name) as AgentName,
      intervalMs: Number(rowObj.interval_ms),
      nextRunAt: Number(rowObj.next_run_at),
      enabled: Number(rowObj.enabled) !== 0,
      title: rowObj.title ? String(rowObj.title) : undefined,
      createdAt: Number(rowObj.created_at),
      updatedAt: Number(rowObj.updated_at),
    };
  }

  const store: PersistenceStore = {
    async migrate() {
      db.run(MIGRATION_V1);
      const versionRow = row<{ version: number }>(
        'SELECT version FROM schema_version LIMIT 1',
      );
      let version = versionRow?.version ?? 0;
      if (versionRow === undefined) {
        run('INSERT INTO schema_version (version) VALUES (?)', [1]);
        version = 1;
      }
      if (version < 2) {
        const cols = rows<{ name: string }>('PRAGMA table_info(work_items)');
        if (!cols.some((c) => c.name === 'project_key')) {
          run('ALTER TABLE work_items ADD COLUMN project_key TEXT');
          run('CREATE INDEX IF NOT EXISTS idx_work_items_project ON work_items(project_key)');
        }
        run('UPDATE schema_version SET version = ?', [SCHEMA_VERSION]);
      }
      scheduleFlush();
    },

    async saveSession(session) {
      const json = serializeSession(session);
      const ts = now();
      run(
        `INSERT INTO session_snapshots (id, snapshot_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET snapshot_json = excluded.snapshot_json, updated_at = excluded.updated_at`,
        [session.id, json, ts],
      );
    },

    async loadSessions() {
      const rawRows = rows<{ snapshot_json: string }>(
        'SELECT snapshot_json FROM session_snapshots ORDER BY updated_at DESC',
      );
      return rawRows.map((r) => deserializeSession(String(r.snapshot_json)));
    },

    async deleteSession(sessionId) {
      run('DELETE FROM session_snapshots WHERE id = ?', [sessionId]);
    },

    async createWorkItem(input) {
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
      run(
        `INSERT INTO work_items (id, title, status, session_id, assignee_agent, project_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.title,
          item.status,
          item.sessionId ?? null,
          item.assigneeAgent ?? null,
          item.projectKey ?? null,
          item.createdAt,
          item.updatedAt,
        ],
      );
      return item;
    },

    async updateWorkItem(id, patch) {
      const existing = await store.getWorkItem(id);
      if (existing === undefined) {
        throw new Error(`work item not found: ${id}`);
      }
      const updated: WorkItem = {
        ...existing,
        ...patch,
        updatedAt: now(),
      };
      run(
        `UPDATE work_items
         SET title = ?, status = ?, session_id = ?, assignee_agent = ?, project_key = ?, updated_at = ?
         WHERE id = ?`,
        [
          updated.title,
          updated.status,
          updated.sessionId ?? null,
          updated.assigneeAgent ?? null,
          updated.projectKey ?? null,
          updated.updatedAt,
          id,
        ],
      );
      return updated;
    },

    async getWorkItem(id) {
      const r = row<Record<string, unknown>>('SELECT * FROM work_items WHERE id = ?', [id]);
      return r === undefined ? undefined : readWorkItem(r);
    },

    async getWorkItemBySessionId(sessionId) {
      const r = row<Record<string, unknown>>(
        'SELECT * FROM work_items WHERE session_id = ? LIMIT 1',
        [sessionId],
      );
      return r === undefined ? undefined : readWorkItem(r);
    },

    async listWorkItems() {
      return rows<Record<string, unknown>>(
        'SELECT * FROM work_items ORDER BY updated_at DESC',
      ).map(readWorkItem);
    },

    async appendActivity(event) {
      run(
        `INSERT INTO activity_events (id, action, actor_name, session_id, task_id, created_at, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          event.id,
          event.action,
          event.actorName,
          event.sessionId ?? null,
          event.taskId ?? null,
          event.createdAt,
          event.details === undefined ? null : JSON.stringify(event.details),
        ],
      );
    },

    async listActivities(limit) {
      const raw = rows<Record<string, unknown>>(
        'SELECT * FROM activity_events ORDER BY created_at DESC LIMIT ?',
        [limit],
      );
      return raw.map((r) => ({
        id: String(r.id),
        action: String(r.action),
        actorName: String(r.actor_name) as AgentName,
        sessionId: r.session_id ? String(r.session_id) : undefined,
        taskId: r.task_id ? String(r.task_id) : undefined,
        createdAt: Number(r.created_at),
        details:
          r.details_json === null || r.details_json === undefined
            ? undefined
            : JSON.parse(String(r.details_json)),
      }));
    },

    async createWakeupJob(input) {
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
      run(
        `INSERT INTO wakeup_jobs (id, kind, agent_name, interval_ms, next_run_at, enabled, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          job.id,
          job.kind,
          job.agentName,
          job.intervalMs,
          job.nextRunAt,
          job.enabled ? 1 : 0,
          job.title ?? null,
          job.createdAt,
          job.updatedAt,
        ],
      );
      return job;
    },

    async updateWakeupJob(id, patch) {
      const r = row<Record<string, unknown>>('SELECT * FROM wakeup_jobs WHERE id = ?', [id]);
      if (r === undefined) throw new Error(`wakeup job not found: ${id}`);
      const existing = readWakeupJob(r);
      const updated: WakeupJob = { ...existing, ...patch, updatedAt: now() };
      run(
        `UPDATE wakeup_jobs SET kind = ?, agent_name = ?, interval_ms = ?, next_run_at = ?, enabled = ?, title = ?, updated_at = ? WHERE id = ?`,
        [
          updated.kind,
          updated.agentName,
          updated.intervalMs,
          updated.nextRunAt,
          updated.enabled ? 1 : 0,
          updated.title ?? null,
          updated.updatedAt,
          id,
        ],
      );
      return updated;
    },

    async deleteWakeupJob(id) {
      run('DELETE FROM wakeup_jobs WHERE id = ?', [id]);
    },

    async listWakeupJobs() {
      return rows<Record<string, unknown>>(
        'SELECT * FROM wakeup_jobs ORDER BY next_run_at ASC',
      ).map(readWakeupJob);
    },

    async listDueWakeupJobs(at) {
      return rows<Record<string, unknown>>(
        'SELECT * FROM wakeup_jobs WHERE enabled = 1 AND next_run_at <= ? ORDER BY next_run_at ASC',
        [at],
      ).map(readWakeupJob);
    },

    async rescheduleWakeupJob(id, nextRunAt) {
      await store.updateWakeupJob(id, { nextRunAt });
    },

    async flush() {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      flushToDisk();
    },
  };

  return store;
}
