/**
 * Heartbeat / Autopilot scheduler — DB-backed wakeup queue with
 * per-agent coalescing and timeout control.
 *
 * Validates: Requirement 15
 */

import type { PersistenceStore } from '../persistence';
import type { WakeupJob } from '../shared/types';

export interface SchedulerHandlers {
  readonly onHeartbeat: (job: WakeupJob) => Promise<void>;
  readonly onAutopilot: (job: WakeupJob) => Promise<void>;
}

export interface SchedulerOptions {
  readonly store: PersistenceStore;
  readonly handlers: SchedulerHandlers;
  readonly tickMs?: number;
  readonly now?: () => number;
  /** Per-agent execution timeout in ms (default 7_200_000 = 2h). */
  readonly jobTimeoutMs?: number;
}

export interface SchedulerHandle {
  stop(): void;
}

const DEFAULT_TIMEOUT_MS = 7_200_000; // 2 hours

export function startScheduler(options: SchedulerOptions): SchedulerHandle {
  const { store, handlers } = options;
  const tickMs = options.tickMs ?? 5_000;
  const now = options.now ?? (() => Date.now());
  const jobTimeoutMs = options.jobTimeoutMs ?? DEFAULT_TIMEOUT_MS;

  let running = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  // Coalescing: track which agents are currently executing.
  const activeAgents = new Set<string>();
  const agentStartTimes = new Map<string, number>();

  async function tick(): Promise<void> {
    if (running) return;
    running = true;
    try {
      const due = await store.listDueWakeupJobs(now());
      for (const job of due) {
        const agentKey = `agent:${job.agentName}`;

        // Coalescing: skip if agent is already executing.
        if (activeAgents.has(agentKey)) continue;

        // Timeout check.
        const startTime = agentStartTimes.get(agentKey);
        if (startTime !== undefined && now() - startTime > jobTimeoutMs) {
          await store.appendActivity({
            id: `timeout-${job.agentName}-${now()}`,
            action: 'heartbeat:timeout',
            actorName: job.agentName,
            createdAt: now(),
            details: { jobId: job.id, elapsedMs: now() - startTime, timeoutMs: jobTimeoutMs },
          });
          activeAgents.delete(agentKey);
          agentStartTimes.delete(agentKey);
        }

        activeAgents.add(agentKey);
        agentStartTimes.set(agentKey, now());

        void (async () => {
          try {
            if (job.kind === 'heartbeat') {
              await handlers.onHeartbeat(job);
            } else {
              await handlers.onAutopilot(job);
            }
          } catch (err) {
            console.warn(`[scheduler] job ${job.id} failed:`, err);
          } finally {
            await store.rescheduleWakeupJob(job.id, now() + job.intervalMs);
            activeAgents.delete(agentKey);
            agentStartTimes.delete(agentKey);
          }
        })();
      }
    } finally {
      running = false;
    }
  }

  timer = setInterval(() => { void tick(); }, tickMs);
  void tick();

  return { stop() { if (timer !== null) clearInterval(timer); timer = null; } };
}
