/**
 * Subscribes to the message bus and mirrors orchestration state into
 * {@link PersistenceStore} (sessions, work items, activity).
 */

import type { MessageBus } from '../message-bus';
import type { OrchestrationEngine } from '../orchestration';
import type { AgentName, SessionId, SwarmMessage } from '../shared/types';
import type { PersistenceStore } from '../persistence/browser';
import { workItemStatusFromSession } from '../persistence/browser';

export interface PersistenceSyncOptions {
  readonly bus: MessageBus;
  readonly engine: OrchestrationEngine;
  readonly store: PersistenceStore;
  readonly now?: () => number;
  readonly idGenerator?: () => string;
}

export interface PersistenceSyncHandle {
  /** Flush pending debounced writes immediately. */
  flush(): Promise<void>;
  dispose(): void;
}

const SAVE_DEBOUNCE_MS = 300;

export function startPersistenceSync(options: PersistenceSyncOptions): PersistenceSyncHandle {
  const { bus, engine, store } = options;
  const now = options.now ?? (() => Date.now());
  const idGenerator =
    options.idGenerator ??
    (() => {
      const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
      if (c?.randomUUID) return c.randomUUID();
      return `act-${Math.random().toString(36).slice(2, 12)}`;
    });

  const pendingSessions = new Set<SessionId>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  async function persistSession(sessionId: SessionId): Promise<void> {
    const session = engine.getSession(sessionId);
    if (session === undefined) return;
    await store.saveSession(session);

    let workItem = await store.getWorkItemBySessionId(sessionId);
    if (workItem === undefined) {
      workItem = await store.createWorkItem({
        title: session.userRequest,
        sessionId: session.id,
        status: workItemStatusFromSession(session),
        projectKey: 'general',
      });
    } else {
      await store.updateWorkItem(workItem.id, {
        title: session.userRequest,
        status: workItemStatusFromSession(session),
      });
    }
  }

  async function flushSessions(): Promise<void> {
    const ids = [...pendingSessions];
    pendingSessions.clear();
    for (const id of ids) {
      await persistSession(id);
    }
  }

  function scheduleSave(sessionId: SessionId): void {
    if (disposed) return;
    pendingSessions.add(sessionId);
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flushSessions();
    }, SAVE_DEBOUNCE_MS);
  }

  async function recordActivity(msg: SwarmMessage): Promise<void> {
    const taskId =
      typeof msg.payload === 'object' &&
      msg.payload !== null &&
      'taskId' in msg.payload &&
      typeof (msg.payload as { taskId: unknown }).taskId === 'string'
        ? (msg.payload as { taskId: string }).taskId
        : undefined;

    await store.appendActivity({
      id: idGenerator(),
      action: msg.kind,
      actorName: msg.sender as AgentName,
      sessionId: msg.sessionId,
      taskId,
      createdAt: now(),
      details: msg.payload,
    });
  }

  const unsub = bus.subscribe({}, (msg) => {
    if (typeof msg.sessionId === 'string') {
      scheduleSave(msg.sessionId);
    }
    void recordActivity(msg).catch(() => {
      /* activity log is best-effort */
    });

    if (msg.kind === 'status' && msg.payload !== undefined) {
      const payload = msg.payload as { event?: string; sessionId?: SessionId };
      if (payload.event === 'session_created' && typeof payload.sessionId === 'string') {
        scheduleSave(payload.sessionId);
      }
    }
  });

  return {
    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await flushSessions();
      await store.flush();
    },
    dispose() {
      disposed = true;
      if (timer !== null) clearTimeout(timer);
      unsub();
    },
  };
}

/** Load persisted sessions into a fresh engine without re-emitting bus events. */
export async function hydrateEngineFromStore(
  engine: OrchestrationEngine,
  store: PersistenceStore,
): Promise<number> {
  const sessions = await store.loadSessions();
  engine.hydrateSessions(sessions);
  return sessions.length;
}
