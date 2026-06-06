/** SQLite schema for ASF persistence (v1). */

export const SCHEMA_VERSION = 2;

export const MIGRATION_V1 = `
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS work_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  session_id TEXT,
  assignee_agent TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_work_items_session ON work_items(session_id);

CREATE TABLE IF NOT EXISTS session_snapshots (
  id TEXT PRIMARY KEY,
  snapshot_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  session_id TEXT,
  task_id TEXT,
  created_at INTEGER NOT NULL,
  details_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_events(created_at DESC);

CREATE TABLE IF NOT EXISTS wakeup_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  interval_ms INTEGER NOT NULL,
  next_run_at INTEGER NOT NULL,
  enabled INTEGER NOT NULL,
  title TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wakeup_next_run ON wakeup_jobs(next_run_at);
`;

/** v2: project_key on work_items (Multica projects alignment). */
export const MIGRATION_V2 = `
ALTER TABLE work_items ADD COLUMN project_key TEXT;
CREATE INDEX IF NOT EXISTS idx_work_items_project ON work_items(project_key);
`;
