/**
 * Execution service — Multica task lifecycle with optional bus emit.
 *
 *   enqueue → claim → start → (progress*) → complete | fail | cancel
 *
 * Validates: Requirements 12.3, 12.5
 */

import type {
  ExecutionHandle,
  ExecutionId,
  RuntimeId,
  SessionId,
  TaskId,
} from '../shared/types';
import {
  buildExecutionProgressPayload,
  buildExecutionStatusPayload,
  eventForStatus,
  type ExecutionProgressPayload,
  type ExecutionStatusPayload,
} from './events';
import { createExecutionTracker, type ExecutionTracker } from './lifecycle';

export interface ExecutionEmitContext {
  readonly executionId: ExecutionId;
  readonly taskId: TaskId;
  readonly sessionId: SessionId;
  readonly runtimeId: RuntimeId;
}

export type ExecutionEmitter = (
  payload: ExecutionStatusPayload | ExecutionProgressPayload,
) => void;

export interface ExecutionService {
  enqueue(input: {
    readonly runtimeId: RuntimeId;
    readonly taskId: TaskId;
    readonly sessionId: SessionId;
  }): ExecutionHandle;
  claim(executionId: ExecutionId): ExecutionHandle;
  start(executionId: ExecutionId): ExecutionHandle;
  progress(
    executionId: ExecutionId,
    chunk: { readonly stream: 'stdout' | 'stderr'; readonly text: string; readonly offset: number },
  ): void;
  complete(executionId: ExecutionId): ExecutionHandle;
  fail(executionId: ExecutionId, errorMessage: string): ExecutionHandle;
  cancel(executionId: ExecutionId, reason?: string): ExecutionHandle;
  get(executionId: ExecutionId): ExecutionHandle | undefined;
  list(): readonly ExecutionHandle[];
}

export function createExecutionService(options?: {
  readonly tracker?: ExecutionTracker;
  readonly emit?: ExecutionEmitter;
  readonly now?: () => number;
}): ExecutionService {
  const tracker = options?.tracker ?? createExecutionTracker(options?.now);
  const emit = options?.emit;

  const ctx = (handle: ExecutionHandle): ExecutionEmitContext => {
    if (handle.taskId === undefined || handle.sessionId === undefined) {
      throw new Error(`execution ${handle.id} missing taskId or sessionId`);
    }
    return {
      executionId: handle.id,
      taskId: handle.taskId,
      sessionId: handle.sessionId,
      runtimeId: handle.runtimeId,
    };
  };

  const emitStatus = (handle: ExecutionHandle): void => {
    if (emit === undefined) return;
    const event = eventForStatus(handle.status);
    if (event === undefined) return;
    const c = ctx(handle);
    emit(
      buildExecutionStatusPayload({
        event,
        executionId: c.executionId,
        taskId: c.taskId,
        sessionId: c.sessionId,
        runtimeId: c.runtimeId,
        status: handle.status,
        errorMessage: handle.errorMessage,
      }),
    );
  };

  return {
    enqueue(input) {
      const handle = tracker.enqueue(input);
      emitStatus(handle);
      return handle;
    },
    claim(executionId) {
      const handle = tracker.transition(executionId, 'claimed');
      emitStatus(handle);
      return handle;
    },
    start(executionId) {
      const handle = tracker.transition(executionId, 'running');
      emitStatus(handle);
      return handle;
    },
    progress(executionId, chunk) {
      const handle = tracker.get(executionId);
      if (handle === undefined || handle.status !== 'running') return;
      if (emit === undefined) return;
      const c = ctx(handle);
      emit(
        buildExecutionProgressPayload({
          executionId: c.executionId,
          taskId: c.taskId,
          sessionId: c.sessionId,
          runtimeId: c.runtimeId,
          stream: chunk.stream,
          text: chunk.text,
          offset: chunk.offset,
        }),
      );
    },
    complete(executionId) {
      const handle = tracker.transition(executionId, 'completed');
      emitStatus(handle);
      return handle;
    },
    fail(executionId, errorMessage) {
      const handle = tracker.transition(executionId, 'failed', errorMessage);
      emitStatus(handle);
      return handle;
    },
    cancel(executionId, reason) {
      const handle = tracker.transition(executionId, 'cancelled', reason);
      emitStatus(handle);
      return handle;
    },
    get(executionId) {
      return tracker.get(executionId);
    },
    list() {
      return tracker.list();
    },
  };
}
