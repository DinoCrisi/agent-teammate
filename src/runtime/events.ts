/**
 * Multica-aligned execution event names (task lifecycle over the bus).
 *
 * Maps to {@link ExecutionStatus} transitions:
 *   task:queued     → queued
 *   task:dispatch   → claimed
 *   task:running    → running
 *   task:progress   → (stream chunk, status unchanged)
 *   task:completed  → completed
 *   task:failed     → failed
 *   task:cancelled  → cancelled
 *
 * Validates: Requirements 12.3, 12.5
 */

import type {
  AgentName,
  ExecutionEventName,
  ExecutionId,
  RuntimeId,
  SessionId,
  SwarmMessage,
  TaskId,
} from '../shared/types';

export const ExecutionEvents = {
  Queued: 'task:queued',
  Dispatch: 'task:dispatch',
  Running: 'task:running',
  Progress: 'task:progress',
  Completed: 'task:completed',
  Failed: 'task:failed',
  Cancelled: 'task:cancelled',
} as const satisfies Record<string, ExecutionEventName>;

export interface ExecutionStatusPayload {
  readonly event: ExecutionEventName;
  readonly executionId: ExecutionId;
  readonly taskId: TaskId;
  readonly sessionId: SessionId;
  readonly runtimeId: RuntimeId;
  readonly status: string;
  readonly errorMessage?: string;
}

export interface ExecutionProgressPayload extends ExecutionStatusPayload {
  readonly event: typeof ExecutionEvents.Progress;
  readonly stream: 'stdout' | 'stderr';
  readonly text: string;
  readonly offset: number;
}

export function buildExecutionStatusPayload(input: {
  readonly event: ExecutionEventName;
  readonly executionId: ExecutionId;
  readonly taskId: TaskId;
  readonly sessionId: SessionId;
  readonly runtimeId: RuntimeId;
  readonly status: string;
  readonly errorMessage?: string;
}): ExecutionStatusPayload {
  return {
    event: input.event,
    executionId: input.executionId,
    taskId: input.taskId,
    sessionId: input.sessionId,
    runtimeId: input.runtimeId,
    status: input.status,
    ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage } : {}),
  };
}

export function buildExecutionProgressPayload(input: {
  readonly executionId: ExecutionId;
  readonly taskId: TaskId;
  readonly sessionId: SessionId;
  readonly runtimeId: RuntimeId;
  readonly stream: 'stdout' | 'stderr';
  readonly text: string;
  readonly offset: number;
}): ExecutionProgressPayload {
  return {
    event: ExecutionEvents.Progress,
    executionId: input.executionId,
    taskId: input.taskId,
    sessionId: input.sessionId,
    runtimeId: input.runtimeId,
    status: 'running',
    stream: input.stream,
    text: input.text,
    offset: input.offset,
  };
}

/** Publish execution lifecycle on the collaboration bus (`kind: status`). */
export function executionToSwarmMessage(input: {
  readonly sender: AgentName;
  readonly sessionId: SessionId;
  readonly payload: ExecutionStatusPayload | ExecutionProgressPayload;
  readonly timestamp: number;
}): SwarmMessage {
  return {
    sender: input.sender,
    receiver: '@coordinator',
    sessionId: input.sessionId,
    kind: 'status',
    payload: input.payload,
    timestamp: input.timestamp,
  };
}

export function eventForStatus(status: string): ExecutionEventName | undefined {
  switch (status) {
    case 'queued':
      return ExecutionEvents.Queued;
    case 'claimed':
      return ExecutionEvents.Dispatch;
    case 'running':
      return ExecutionEvents.Running;
    case 'completed':
      return ExecutionEvents.Completed;
    case 'failed':
      return ExecutionEvents.Failed;
    case 'cancelled':
      return ExecutionEvents.Cancelled;
    default:
      return undefined;
  }
}
