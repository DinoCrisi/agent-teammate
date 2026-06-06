/**
 * Execution lifecycle tests — Multica-aligned transitions.
 *
 * **Feature: agent-swarm-framework, Property 37: Execution lifecycle transitions**
 * Validates: Requirements 12.3, 12.5
 */

import { describe, expect, test } from 'vitest';
import {
  ExecutionEvents,
  buildExecutionProgressPayload,
  eventForStatus,
} from './events';
import { createExecutionService } from './execution-service';
import {
  ExecutionTransitionError,
  canTransition,
  createExecutionTracker,
} from './lifecycle';

describe('execution lifecycle transitions', () => {
  test('happy path queued → claimed → running → completed', () => {
    const svc = createExecutionService();
    const h = svc.enqueue({
      runtimeId: 'local:cli:claude',
      taskId: 't1',
      sessionId: 's1',
    });
    expect(h.status).toBe('queued');
    expect(svc.claim(h.id).status).toBe('claimed');
    expect(svc.start(h.id).status).toBe('running');
    expect(svc.complete(h.id).status).toBe('completed');
  });

  test('illegal transition running → queued throws', () => {
    const tracker = createExecutionTracker();
    const h = tracker.enqueue({
      runtimeId: 'local:cli:codex',
      taskId: 't2',
      sessionId: 's2',
    });
    tracker.transition(h.id, 'claimed');
    tracker.transition(h.id, 'running');
    expect(() => tracker.transition(h.id, 'queued')).toThrow(ExecutionTransitionError);
  });

  test('canTransition matches allowed matrix', () => {
    expect(canTransition('queued', 'claimed')).toBe(true);
    expect(canTransition('queued', 'running')).toBe(false);
    expect(canTransition('running', 'failed')).toBe(true);
    expect(canTransition('completed', 'running')).toBe(false);
  });

  test('service emits status events on lifecycle', () => {
    const events: string[] = [];
    const svc = createExecutionService({
      emit: (p) => events.push(p.event),
    });
    const h = svc.enqueue({
      runtimeId: 'local:cli:claude',
      taskId: 't1',
      sessionId: 's1',
    });
    svc.claim(h.id);
    svc.start(h.id);
    svc.progress(h.id, { stream: 'stdout', text: 'hi', offset: 0 });
    svc.complete(h.id);
    expect(events).toEqual([
      ExecutionEvents.Queued,
      ExecutionEvents.Dispatch,
      ExecutionEvents.Running,
      ExecutionEvents.Progress,
      ExecutionEvents.Completed,
    ]);
  });

  test('eventForStatus maps execution statuses', () => {
    expect(eventForStatus('claimed')).toBe(ExecutionEvents.Dispatch);
    expect(eventForStatus('running')).toBe(ExecutionEvents.Running);
  });

  test('progress payload includes stream chunk', () => {
    const p = buildExecutionProgressPayload({
      executionId: 'exec-1',
      taskId: 't1',
      sessionId: 's1',
      runtimeId: 'local:cli:claude',
      stream: 'stderr',
      text: 'warn',
      offset: 42,
    });
    expect(p.event).toBe(ExecutionEvents.Progress);
    expect(p.text).toBe('warn');
    expect(p.offset).toBe(42);
  });
});
