/**
 * Property tests for the orchestration engine (tasks 8.7 – 8.18).
 *
 * Each test is annotated with the design-document property number it
 * realizes, plus the requirement clauses it ultimately validates.
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { createMessageBus } from '../message-bus';
import {
  SessionStatus,
  TaskStatus,
  type AgentName,
  type Artifact,
  type SwarmMessage,
  type TaskId,
  type TaskNode,
} from '../shared/types';
import { arbAgentName, arbUuid } from '../shared/protocol/arbitraries';
import { createOrchestrationEngine } from './engine';
import {
  arbArtifact,
  arbTaskTemplate,
  arbUserRequest,
  arbWorkerPort,
  deterministicIdGenerator,
} from './arbitraries';
import {
  makeCoordinator,
  makeSkillIndex,
  makeWorkerRegistry,
} from './test-stubs';
import type { TaskTemplate, WorkerPort } from './ports';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BasicHarness {
  engine: ReturnType<typeof createOrchestrationEngine>;
  publishedMessages: SwarmMessage[];
  bus: ReturnType<typeof createMessageBus>;
}

function makeHarness(opts: {
  workers?: readonly WorkerPort[];
  decomposition?: readonly TaskTemplate[];
  reviewDecisions?: Record<string, { kind: 'approved' } | { kind: 'rejected'; feedback: string }>;
  selectedSkillIds?: readonly string[];
  skillEntries?: readonly { id: string; name: string; description: string }[];
  skillBodies?: Record<string, string>;
  idGenerator?: () => string;
} = {}): BasicHarness {
  const bus = createMessageBus({ now: () => 0 });
  const publishedMessages: SwarmMessage[] = [];
  bus.subscribe({}, (m) => publishedMessages.push(m));

  const engine = createOrchestrationEngine({
    bus,
    coordinator: makeCoordinator({
      decomposition: opts.decomposition,
      reviewDecisions: opts.reviewDecisions,
      selectedSkillIds: opts.selectedSkillIds,
    }),
    workers: makeWorkerRegistry(opts.workers ?? []),
    skillIndex: makeSkillIndex({
      entries: opts.skillEntries,
      bodies: opts.skillBodies,
    }),
    now: () => 1,
    idGenerator: opts.idGenerator ?? deterministicIdGenerator(),
  });
  return { engine, publishedMessages, bus };
}

// ===========================================================================
// 8.7 — Property 1: Unique session IDs
// ===========================================================================

describe('orchestration — unique session IDs', () => {
  // **Feature: agent-swarm-framework, Property 1: Unique session IDs**
  // Validates: Requirements 1.1
  test('every createSession call yields a fresh, non-empty id', () => {
    fc.assert(
      fc.property(fc.array(arbUserRequest, { minLength: 1, maxLength: 20 }), (requests) => {
        const { engine } = makeHarness();
        const ids = requests.map((r) => engine.createSession(r).id);
        // Non-empty
        for (const id of ids) {
          expect(typeof id).toBe('string');
          expect(id.length).toBeGreaterThan(0);
        }
        // Pairwise distinct
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.8 — Property 2: Decomposition is structurally valid
// ===========================================================================

describe('orchestration — decomposition structure', () => {
  // **Feature: agent-swarm-framework, Property 2: Decomposition is structurally valid**
  // Validates: Requirements 1.2
  test('all materialized task nodes carry non-empty goal/suggestedAgent and a present input', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbTaskTemplate(), { minLength: 1, maxLength: 6 }),
        arbUserRequest,
        async (templates, request) => {
          const { engine } = makeHarness({ decomposition: templates });
          const session = engine.createSession(request);
          const next = await engine.decomposeSession(session.id);

          expect(next.tasks).toHaveLength(templates.length);
          for (const t of next.tasks) {
            expect(typeof t.goal).toBe('string');
            expect(t.goal.length).toBeGreaterThan(0);
            expect(typeof t.suggestedAgent).toBe('string');
            expect(t.suggestedAgent.length).toBeGreaterThan(0);
            expect('input' in t).toBe(true);
            expect(t.status).toBe(TaskStatus.Unassigned);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.9 — Property 3: Dispatch respects suggested-agent matching
// ===========================================================================

describe('orchestration — dispatch matching', () => {
  // **Feature: agent-swarm-framework, Property 3: Dispatch respects suggested-agent matching**
  // Validates: Requirements 1.3, 1.4
  test('matched tasks become assigned with assigneeId set; unmatched stay unassigned', async () => {
    // Build a small worker pool with unique names, then sample task
    // suggestions either from inside or outside that pool.
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 4, selector: (n) => n })
      .chain((names) => {
        const agentName = fc.constantFrom(...names);
        const arbWorker = arbWorkerPort(agentName);
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 4, selector: (w) => w.agentName })
          .chain((workers) =>
            fc.record({
              workers: fc.constant(workers),
              templates: fc.array(
                fc.record({
                  goal: fc.string({ minLength: 1, maxLength: 12 }),
                  input: fc.constant(null),
                  // 50/50 in-pool vs out-of-pool suggested agent.
                  suggestedAgent: fc.oneof(
                    fc.constantFrom(...workers.map((w) => w.agentName)),
                    arbAgentName.map((n) => `${n}_unknown_z`),
                  ),
                }),
                { minLength: 1, maxLength: 6 },
              ),
            }),
          );
      });

    await fc.assert(
      fc.asyncProperty(arbScenario, arbUserRequest, async ({ workers, templates }, request) => {
        const { engine } = makeHarness({ workers, decomposition: templates });
        const session = engine.createSession(request);
        await engine.decomposeSession(session.id);
        const dispatched = engine.dispatch(session.id);

        for (const task of dispatched.tasks) {
          const matchingWorker = workers.find((w) => w.agentName === task.suggestedAgent);
          if (matchingWorker !== undefined) {
            expect(task.status).toBe(TaskStatus.Assigned);
            expect(task.assigneeId).toBe(matchingWorker.agentId);
          } else {
            expect(task.status).toBe(TaskStatus.Unassigned);
            expect(task.assigneeId).toBeUndefined();
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.10 — Property 4: Dispatch sets state and timestamp atomically
// ===========================================================================

describe('orchestration — dispatch atomicity', () => {
  // **Feature: agent-swarm-framework, Property 4: Dispatch sets state and timestamp atomically**
  // Validates: Requirements 1.5
  test('every newly-assigned task has a positive assignedAt set in the same transition', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 4, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 4, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `goal-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(
        arbScenario,
        arbUserRequest,
        fc.integer({ min: 1, max: 1_000_000 }),
        async ({ workers, templates }, request, t0) => {
          const bus = createMessageBus({ now: () => t0 });
          const engine = createOrchestrationEngine({
            bus,
            coordinator: makeCoordinator({ decomposition: templates }),
            workers: makeWorkerRegistry(workers),
            skillIndex: makeSkillIndex(),
            now: () => t0,
            idGenerator: deterministicIdGenerator(),
          });

          const session = engine.createSession(request);
          await engine.decomposeSession(session.id);
          const dispatched = engine.dispatch(session.id);

          for (const task of dispatched.tasks) {
            if (task.status === TaskStatus.Assigned) {
              expect(typeof task.assignedAt).toBe('number');
              expect(task.assignedAt).toBe(t0);
              expect(task.assignedAt as number).toBeGreaterThan(0);
            } else {
              expect(task.assignedAt).toBeUndefined();
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.11 — Property 5: Worker start transitions to in_progress
// ===========================================================================

describe('orchestration — worker start', () => {
  // **Feature: agent-swarm-framework, Property 5: Worker start transitions to in_progress**
  // Validates: Requirements 2.1
  test('startTask moves an assigned task to in_progress', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 4, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 4, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `g-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(arbScenario, arbUserRequest, async ({ workers, templates }, request) => {
        const { engine } = makeHarness({ workers, decomposition: templates });
        const session = engine.createSession(request);
        await engine.decomposeSession(session.id);
        const dispatched = engine.dispatch(session.id);

        for (const task of dispatched.tasks) {
          if (task.status !== TaskStatus.Assigned) continue;
          const after = engine.startTask(task.id);
          const updated = after.tasks.find((t) => t.id === task.id);
          expect(updated?.status).toBe(TaskStatus.InProgress);
        }
      }),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.12 — Property 6: Artifact submission has required structure and routes
// ===========================================================================

describe('orchestration — artifact submission', () => {
  // **Feature: agent-swarm-framework, Property 6: Artifact submission has required structure and routes to coordinator**
  // Validates: Requirements 2.2, 2.3
  test('submitArtifact validates the artifact, transitions to submitted, and emits exactly one routed message', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 3, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 3, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `g-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(
        arbScenario,
        fc.array(arbArtifact, { minLength: 1, maxLength: 3 }),
        arbUserRequest,
        async ({ workers, templates }, artifacts, request) => {
          const harness = makeHarness({ workers, decomposition: templates });
          const session = harness.engine.createSession(request);
          await harness.engine.decomposeSession(session.id);
          let current = harness.engine.dispatch(session.id);
          // Snapshot bus state at this point — count submit messages from now on.
          const submitMessagesBaseline = harness.publishedMessages.filter(
            (m) => m.kind === 'artifact_submit',
          ).length;

          const assignedTasks = current.tasks.filter(
            (t) => t.status === TaskStatus.Assigned,
          );
          for (let i = 0; i < assignedTasks.length; i += 1) {
            const task = assignedTasks[i] as TaskNode;
            const artifact = artifacts[i % artifacts.length] as Artifact;
            harness.engine.startTask(task.id);
            current = harness.engine.submitArtifact(task.id, artifact);

            const updated = current.tasks.find((t) => t.id === task.id);
            // Status transitioned correctly.
            expect(updated?.status).toBe(TaskStatus.Submitted);
            // Artifact retained.
            expect(updated?.artifact).toEqual(artifact);
            // Required structural fields persist on the task's artifact.
            expect('content' in (updated?.artifact ?? {})).toBe(true);
            expect(typeof updated?.artifact?.log).toBe('string');
            expect(typeof updated?.artifact?.tokensUsed).toBe('number');
          }

          const submits = harness.publishedMessages.filter(
            (m) => m.kind === 'artifact_submit',
          );
          // Exactly one artifact_submit per submission.
          expect(submits.length - submitMessagesBaseline).toBe(assignedTasks.length);
          // Each submit is routed to the coordinator.
          for (const m of submits) {
            expect(m.receiver).toBe('@coordinator');
            expect(m.sessionId).toBe(session.id);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.13 — Property 7: Worker failures are recorded
// ===========================================================================

describe('orchestration — worker failure recording', () => {
  // **Feature: agent-swarm-framework, Property 7: Worker failures are recorded**
  // Validates: Requirements 2.4
  test('failTask transitions in_progress → failed and stores the error message', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 3, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 3, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `g-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(
        arbScenario,
        fc.string({ minLength: 1, maxLength: 32 }),
        arbUserRequest,
        async ({ workers, templates }, errorMessage, request) => {
          const { engine } = makeHarness({ workers, decomposition: templates });
          const session = engine.createSession(request);
          await engine.decomposeSession(session.id);
          let current = engine.dispatch(session.id);

          for (const task of current.tasks) {
            if (task.status !== TaskStatus.Assigned) continue;
            engine.startTask(task.id);
            current = engine.failTask(task.id, errorMessage);
            const updated = current.tasks.find((t) => t.id === task.id);
            expect(updated?.status).toBe(TaskStatus.Failed);
            expect(updated?.errorMessage).toBe(errorMessage);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.14 — Property 8: Review decisions are binary and propagate state
// ===========================================================================

describe('orchestration — review decisions', () => {
  // **Feature: agent-swarm-framework, Property 8: Review decisions are binary and propagate state correctly**
  // Validates: Requirements 3.1, 3.2
  test('approved → approved; rejected → assigned with non-empty reviewFeedback', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 3, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 3, selector: (w) => w.agentName })
          .chain((workers) =>
            fc.record({
              workers: fc.constant(workers),
              templates: fc.constant(
                workers.map<TaskTemplate>((w, i) => ({
                  goal: `g-${i}`,
                  input: null,
                  suggestedAgent: w.agentName,
                })),
              ),
              decisions: fc.array(fc.boolean(), {
                minLength: workers.length,
                maxLength: workers.length,
              }),
              feedback: fc.string({ minLength: 1, maxLength: 16 }),
            }),
          );
      });

    await fc.assert(
      fc.asyncProperty(
        arbScenario,
        arbUserRequest,
        async ({ workers, templates, decisions, feedback }, request) => {
          // First decompose+dispatch to learn the task ids, then set up
          // an engine with a coordinator stub keyed on those ids.
          const { engine: probe } = makeHarness({
            workers,
            decomposition: templates,
            idGenerator: deterministicIdGenerator('probe'),
          });
          const session = probe.createSession(request);
          await probe.decomposeSession(session.id);
          const dispatched = probe.dispatch(session.id);
          const taskIds = dispatched.tasks.map((t) => t.id);

          const reviewDecisions: Record<
            string,
            { kind: 'approved' } | { kind: 'rejected'; feedback: string }
          > = {};
          taskIds.forEach((id, i) => {
            reviewDecisions[id] = decisions[i]
              ? { kind: 'approved' }
              : { kind: 'rejected', feedback };
          });

          // Now build the *real* engine with the same id generator so
          // the produced task ids match `taskIds`.
          const { engine } = makeHarness({
            workers,
            decomposition: templates,
            reviewDecisions,
            idGenerator: deterministicIdGenerator('probe'),
          });

          const realSession = engine.createSession(request);
          await engine.decomposeSession(realSession.id);
          let current = engine.dispatch(realSession.id);
          for (const task of current.tasks) {
            if (task.status !== TaskStatus.Assigned) continue;
            engine.startTask(task.id);
            current = engine.submitArtifact(task.id, {
              content: 'x',
              log: '',
              tokensUsed: 0,
            });
            current = await engine.reviewTask(task.id);

            const updated = current.tasks.find((t) => t.id === task.id);
            const decision = reviewDecisions[task.id];
            if (decision?.kind === 'approved') {
              expect(updated?.status).toBe(TaskStatus.Approved);
              expect(updated?.reviewFeedback).toBeUndefined();
            } else {
              expect(updated?.status).toBe(TaskStatus.Assigned);
              expect(typeof updated?.reviewFeedback).toBe('string');
              expect((updated?.reviewFeedback ?? '').length).toBeGreaterThan(0);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.15 — Property 9: Full approval implies delivery
// ===========================================================================

describe('orchestration — full approval triggers delivery', () => {
  // **Feature: agent-swarm-framework, Property 9: Full approval implies delivery**
  // Validates: Requirements 3.3
  test('after every task is approved, finalize delivers and sets a non-undefined bundle', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 3, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 3, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `g-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(arbScenario, arbUserRequest, async ({ workers, templates }, request) => {
        const { engine } = makeHarness({ workers, decomposition: templates });
        const session = engine.createSession(request);
        await engine.decomposeSession(session.id);
        let current = engine.dispatch(session.id);

        for (const task of current.tasks) {
          if (task.status !== TaskStatus.Assigned) continue;
          engine.startTask(task.id);
          current = engine.submitArtifact(task.id, {
            content: 'x',
            log: '',
            tokensUsed: 0,
          });
          current = await engine.reviewTask(task.id);
        }

        const allApproved = current.tasks.every((t) => t.status === TaskStatus.Approved);
        if (!allApproved) return; // Pre-condition not met for this run.

        const delivered = await engine.finalize(session.id);
        expect(delivered.status).toBe(SessionStatus.Delivered);
        expect(delivered.delivery).toBeDefined();
      }),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.16 — Property 10: Delivery emits a UI event
// ===========================================================================

describe('orchestration — delivery event', () => {
  // **Feature: agent-swarm-framework, Property 10: Delivery emits a UI event**
  // Validates: Requirements 3.4
  test('a session_delivered status message is published exactly once on finalize', async () => {
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 1, maxLength: 3, selector: (n) => n })
      .chain((names) => {
        const arbWorker = arbWorkerPort(fc.constantFrom(...names));
        return fc
          .uniqueArray(arbWorker, { minLength: 1, maxLength: 3, selector: (w) => w.agentName })
          .map((workers) => ({
            workers,
            templates: workers.map<TaskTemplate>((w, i) => ({
              goal: `g-${i}`,
              input: null,
              suggestedAgent: w.agentName,
            })),
          }));
      });

    await fc.assert(
      fc.asyncProperty(arbScenario, arbUserRequest, async ({ workers, templates }, request) => {
        const harness = makeHarness({ workers, decomposition: templates });
        const session = harness.engine.createSession(request);
        await harness.engine.decomposeSession(session.id);
        let current = harness.engine.dispatch(session.id);

        for (const task of current.tasks) {
          if (task.status !== TaskStatus.Assigned) continue;
          harness.engine.startTask(task.id);
          current = harness.engine.submitArtifact(task.id, {
            content: 'x',
            log: '',
            tokensUsed: 0,
          });
          current = await harness.engine.reviewTask(task.id);
        }

        const allApproved = current.tasks.every((t) => t.status === TaskStatus.Approved);
        if (!allApproved) return;

        await harness.engine.finalize(session.id);
        const delivered = harness.publishedMessages.filter(
          (m) =>
            m.kind === 'status' &&
            (m.payload as { event?: string } | undefined)?.event === 'session_delivered' &&
            m.sessionId === session.id,
        );
        expect(delivered.length).toBe(1);
        expect((delivered[0] as SwarmMessage).payload).toEqual({
          event: 'session_delivered',
          sessionId: session.id,
        });
      }),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.17 — Property 27: Skill index is loaded before full skill bodies
// ===========================================================================

describe('orchestration — progressive skill disclosure (index first)', () => {
  // **Feature: agent-swarm-framework, Property 27: Skill index is loaded before full skill bodies**
  // Validates: Requirements 9.3
  test('phase-1 selectSkills sees only index entries; no bodies are read before phase 2', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 8 }),
            name: fc.string({ minLength: 1, maxLength: 8 }),
            description: fc.string({ maxLength: 16 }),
          }),
          { minLength: 0, maxLength: 5 },
        ),
        arbUserRequest,
        async (entries, request) => {
          // Make ids unique
          const seen = new Set<string>();
          const uniqueEntries = entries.filter((e) => {
            if (seen.has(e.id)) return false;
            seen.add(e.id);
            return true;
          });

          let phase1ReadIds: readonly string[] = [];
          let phase1Captured: ReturnType<typeof makeSkillIndex> | undefined;
          const skillIndex = makeSkillIndex({ entries: uniqueEntries });
          phase1Captured = skillIndex;

          const bus = createMessageBus({ now: () => 0 });
          const engine = createOrchestrationEngine({
            bus,
            workers: makeWorkerRegistry([]),
            skillIndex,
            now: () => 0,
            idGenerator: deterministicIdGenerator(),
            coordinator: {
              async selectSkills(req) {
                // Capture: at the time of the phase-1 call, no body has been read.
                phase1ReadIds = phase1Captured?.readIds ?? [];
                // Coordinator sees the entries provided.
                expect(req.skillIndex.map((e) => e.id).sort()).toEqual(
                  uniqueEntries.map((e) => e.id).sort(),
                );
                return { selectedSkillIds: [] };
              },
              async decompose() {
                return { tasks: [] };
              },
              async review() {
                return { kind: 'approved' };
              },
              async finalize(s) {
                return {
                  sessionId: s.id,
                  summary: 'ok',
                  artifacts: [],
                  deliveredAt: 0,
                };
              },
            },
          });

          const session = engine.createSession(request);
          await engine.decomposeSession(session.id);
          // 9.3 — bodies were not consulted before / during phase 1.
          expect(phase1ReadIds).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 8.18 — Property 28: Selected skill bodies are injected on demand
// ===========================================================================

describe('orchestration — progressive skill disclosure (selected bodies only)', () => {
  // **Feature: agent-swarm-framework, Property 28: Selected skill bodies are injected on demand**
  // Validates: Requirements 9.4
  test('decompose receives bodies only for ids the coordinator selected, and no others are read', async () => {
    const arbEntries = fc
      .array(
        fc.record({
          id: fc.string({ minLength: 1, maxLength: 8 }),
          name: fc.string({ minLength: 1, maxLength: 8 }),
          description: fc.string({ maxLength: 16 }),
        }),
        { minLength: 1, maxLength: 5 },
      )
      .map((entries) => {
        const seen = new Set<string>();
        return entries.filter((e) => {
          if (seen.has(e.id)) return false;
          seen.add(e.id);
          return true;
        });
      })
      .filter((es) => es.length >= 1);

    await fc.assert(
      fc.asyncProperty(
        arbEntries,
        fc.array(fc.boolean(), { minLength: 1, maxLength: 5 }),
        arbUserRequest,
        async (entries, mask, request) => {
          const selectedIds = entries
            .filter((_, i) => mask[i % mask.length] === true)
            .map((e) => e.id);

          const skillIndex = makeSkillIndex({
            entries,
            bodies: Object.fromEntries(entries.map((e) => [e.id, `body-${e.id}`])),
          });

          let receivedBodies: readonly { id: string; body: string }[] = [];
          const bus = createMessageBus({ now: () => 0 });
          const engine = createOrchestrationEngine({
            bus,
            workers: makeWorkerRegistry([]),
            skillIndex,
            now: () => 0,
            idGenerator: deterministicIdGenerator(),
            coordinator: {
              async selectSkills() {
                return { selectedSkillIds: selectedIds };
              },
              async decompose(req) {
                receivedBodies = req.skillBodies;
                return { tasks: [] };
              },
              async review() {
                return { kind: 'approved' };
              },
              async finalize(s) {
                return {
                  sessionId: s.id,
                  summary: 'ok',
                  artifacts: [],
                  deliveredAt: 0,
                };
              },
            },
          });

          const session = engine.createSession(request);
          await engine.decomposeSession(session.id);

          const expectedIds = Array.from(new Set(selectedIds));
          // Only selected bodies were read from the index.
          expect([...skillIndex.readIds].sort()).toEqual([...expectedIds].sort());
          // Decompose received exactly those bodies.
          expect(receivedBodies.map((b) => b.id).sort()).toEqual([...expectedIds].sort());
          // Un-selected bodies do NOT appear.
          for (const e of entries) {
            const present = receivedBodies.some((b) => b.id === e.id);
            expect(present).toBe(expectedIds.includes(e.id));
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Quiet "unused" lints for imports kept for symmetry with neighbouring tests.
void (arbUuid as unknown);
void (arbAgentName as unknown);
void ({} as TaskId);
void ({} as AgentName);

// ---------------------------------------------------------------------------
// hydrateSessions — restore persisted state without bus events
// ---------------------------------------------------------------------------

describe('hydrateSessions', () => {
  test('restores sessions and task index without publishing', () => {
    const { engine, publishedMessages, bus } = makeHarness();
    const session = engine.createSession('first');
    publishedMessages.length = 0;

    const freshBus = createMessageBus({ now: () => 0 });
    const freshPublished: SwarmMessage[] = [];
    freshBus.subscribe({}, (m) => freshPublished.push(m));

    const freshEngine = createOrchestrationEngine({
      bus: freshBus,
      coordinator: makeCoordinator({}),
      workers: makeWorkerRegistry([]),
      skillIndex: makeSkillIndex(),
      now: () => 1,
      idGenerator: deterministicIdGenerator(),
    });

    freshEngine.hydrateSessions([session]);
    expect(freshEngine.listSessions()).toHaveLength(1);
    expect(freshEngine.getSession(session.id)?.userRequest).toBe('first');
    expect(freshPublished).toHaveLength(0);
  });
});
