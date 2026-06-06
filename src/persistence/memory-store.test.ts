import { describe, expect, test } from 'vitest';
import { SessionStatus, type SwarmSession } from '../shared/types';
import { createMemoryPersistenceStore } from './memory-store';
import { workItemStatusFromSession } from './work-item-mapper';

function sampleSession(id: string): SwarmSession {
  return {
    id,
    userRequest: 'build feature',
    status: SessionStatus.Created,
    tasks: [],
    createdAt: 1000,
  };
}

describe('memory persistence store', () => {
  test('round-trips session snapshots', async () => {
    const store = createMemoryPersistenceStore({ now: () => 2000 });
    await store.migrate();
    const session = sampleSession('sess-1');
    await store.saveSession(session);
    const loaded = await store.loadSessions();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe('sess-1');
    expect(loaded[0]?.userRequest).toBe('build feature');
  });

  test('creates and updates work items', async () => {
    const store = createMemoryPersistenceStore({ now: () => 3000, idGenerator: () => 'wi-1' });
    await store.migrate();
    const item = await store.createWorkItem({
      title: 'Ship R6',
      sessionId: 'sess-1',
      status: 'todo',
    });
    expect(item.id).toBe('wi-1');
    const updated = await store.updateWorkItem('wi-1', { status: 'in_progress' });
    expect(updated.status).toBe('in_progress');
    const bySession = await store.getWorkItemBySessionId('sess-1');
    expect(bySession?.id).toBe('wi-1');
    expect((await store.listWorkItems()).length).toBe(1);
  });

  test('maps session status to work item status', () => {
    expect(
      workItemStatusFromSession({
        ...sampleSession('s'),
        status: SessionStatus.Executing,
      }),
    ).toBe('in_progress');
    expect(
      workItemStatusFromSession({
        ...sampleSession('s'),
        status: SessionStatus.Delivered,
      }),
    ).toBe('done');
  });
});

describe('sql.js persistence store', () => {
  test('round-trips on disk when available', async () => {
    const { createSqlJsPersistenceStore } = await import('./sqljs-store');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const fullPath = path.join(os.tmpdir(), `asf-test-${Date.now()}.db`);

    try {
      const store = await createSqlJsPersistenceStore({
        dbPath: fullPath,
        now: () => 4000,
        idGenerator: () => 'wi-sql',
      });
      await store.migrate();
      await store.saveSession(sampleSession('sess-sql'));
      const item = await store.createWorkItem({
        title: 'SQL item',
        sessionId: 'sess-sql',
      });
      expect(item.id).toBe('wi-sql');
      await store.flush();

      const store2 = await createSqlJsPersistenceStore({ dbPath: fullPath, now: () => 4000 });
      await store2.migrate();
      const sessions = await store2.loadSessions();
      expect(sessions.some((s) => s.id === 'sess-sql')).toBe(true);
      expect((await store2.listWorkItems()).some((w) => w.id === 'wi-sql')).toBe(true);
    } finally {
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
  });
});
