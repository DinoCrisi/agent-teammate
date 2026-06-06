/**
 * Execution handle lifecycle — enqueue → claim → start → complete/fail.
 *
 * Pure in-memory tracker; streaming and spawn live in main/cli-agents.
 *
 * Validates: Requirements 12.3
 */

import type { ExecutionHandle, ExecutionId, ExecutionStatus, RuntimeId } from '../shared/types';

export class ExecutionTransitionError extends Error {
  constructor(
    readonly executionId: ExecutionId,
    readonly from: ExecutionStatus,
    readonly to: ExecutionStatus,
  ) {
    super(`illegal execution transition ${from} → ${to} (${executionId})`);
    this.name = 'ExecutionTransitionError';
  }
}

const ALLOWED: Readonly<Record<ExecutionStatus, readonly ExecutionStatus[]>> = {
  queued: ['claimed', 'cancelled'],
  claimed: ['running', 'cancelled'],
  running: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};

export interface ExecutionTracker {
  enqueue(input: {
    readonly runtimeId: RuntimeId;
    readonly taskId?: string;
    readonly sessionId?: string;
  }): ExecutionHandle;
  transition(id: ExecutionId, status: ExecutionStatus, errorMessage?: string): ExecutionHandle;
  get(id: ExecutionId): ExecutionHandle | undefined;
  list(): readonly ExecutionHandle[];
}

let nextExec = 1;

export function createExecutionTracker(now: () => number = Date.now): ExecutionTracker {
  const handles = new Map<ExecutionId, ExecutionHandle>();

  return {
    enqueue(input) {
      const id = `exec-${nextExec++}-${now().toString(36)}`;
      const handle: ExecutionHandle = {
        id,
        runtimeId: input.runtimeId,
        taskId: input.taskId,
        sessionId: input.sessionId,
        status: 'queued',
        queuedAt: now(),
      };
      handles.set(id, handle);
      return handle;
    },
    transition(id, status, errorMessage) {
      const prev = handles.get(id);
      if (prev === undefined) {
        throw new Error(`execution not found: ${id}`);
      }
      if (!ALLOWED[prev.status].includes(status)) {
        throw new ExecutionTransitionError(id, prev.status, status);
      }
      const ts = now();
      const next: ExecutionHandle = {
        ...prev,
        status,
        errorMessage: errorMessage ?? prev.errorMessage,
        claimedAt: status === 'claimed' && prev.claimedAt === undefined ? ts : prev.claimedAt,
        startedAt: status === 'running' && prev.startedAt === undefined ? ts : prev.startedAt,
        finishedAt:
          status === 'completed' || status === 'failed' || status === 'cancelled'
            ? ts
            : prev.finishedAt,
      };
      handles.set(id, next);
      return next;
    },
    get(id) {
      return handles.get(id);
    },
    list() {
      return [...handles.values()];
    },
  };
}

export function canTransition(from: ExecutionStatus, to: ExecutionStatus): boolean {
  return ALLOWED[from].includes(to);
}
