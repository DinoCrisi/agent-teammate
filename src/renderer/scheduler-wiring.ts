/**
 * Renderer wiring for heartbeat / autopilot jobs.
 */

import type { OrchestrationEngine } from '../orchestration';
import type { PersistenceStore } from '../persistence/browser';
import type { AgentName, WakeupJob } from '../shared/types';
import { startScheduler, type SchedulerHandle } from '../scheduler';

export interface SchedulerWiringOptions {
  readonly store: PersistenceStore;
  readonly engine: OrchestrationEngine;
  readonly agents: readonly AgentName[];
  readonly now?: () => number;
  readonly idGenerator?: () => string;
}

export function wireScheduler(options: SchedulerWiringOptions): SchedulerHandle {
  const { store, engine, agents } = options;
  const now = options.now ?? (() => Date.now());
  const idGenerator =
    options.idGenerator ??
    (() => {
      const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
      if (c?.randomUUID) return c.randomUUID();
      return `sched-${Math.random().toString(36).slice(2, 12)}`;
    });

  return startScheduler({
    store,
    now,
    handlers: {
      async onHeartbeat(job) {
        await store.appendActivity({
          id: idGenerator(),
          action: 'heartbeat:tick',
          actorName: job.agentName,
          createdAt: now(),
          details: { jobId: job.id },
        });

        const items = await store.listWorkItems();
        const candidate = items.find(
          (w) =>
            w.status === 'todo' &&
            (w.assigneeAgent === undefined || w.assigneeAgent === job.agentName),
        );
        if (candidate?.sessionId !== undefined) return;

        if (candidate !== undefined) {
          const session = engine.createSession(candidate.title);
          await store.updateWorkItem(candidate.id, {
            sessionId: session.id,
            assigneeAgent: job.agentName,
            status: 'in_progress',
          });
          return;
        }

        if (agents.includes(job.agentName)) {
          /* agent alive — noop when inbox empty */
        }
      },

      async onAutopilot(job) {
        const title =
          job.title?.trim() ||
          `Autopilot ${new Date(now()).toLocaleString()} → ${job.agentName}`;

        const workItem = await store.createWorkItem({
          title,
          status: 'todo',
          assigneeAgent: job.agentName,
        });
        const session = engine.createSession(title);
        await store.updateWorkItem(workItem.id, {
          sessionId: session.id,
          status: 'in_progress',
        });
        await store.appendActivity({
          id: idGenerator(),
          action: 'autopilot:spawn',
          actorName: job.agentName,
          sessionId: session.id,
          createdAt: now(),
          details: { jobId: job.id, workItemId: workItem.id },
        });
      },
    },
  });
}
