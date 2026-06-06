import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { createMessageBus } from './bus';
import { AgentQueue, createAgentStep } from './agent-queue';
import type { AgentName, SessionId, SwarmMessage } from '../shared/types';
import { arbAgentName, arbUuid } from '../shared/protocol/arbitraries';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Generate a non-empty set of unique agent names plus a chosen target
 * inside that set.
 */
const arbAgentSetWithTarget = fc
  .uniqueArray(arbAgentName, { minLength: 1, maxLength: 8, selector: (n) => n })
  .chain((agents) =>
    fc.record({
      agents: fc.constant(agents),
      target: fc.constantFrom(...agents),
    }),
  );

function snapshotAll(
  bus: ReturnType<typeof createMessageBus>,
  agents: readonly AgentName[],
): Map<AgentName, readonly SwarmMessage[]> {
  const out = new Map<AgentName, readonly SwarmMessage[]>();
  for (const a of agents) {
    const q = bus.getQueue(a);
    out.set(a, q ? q.snapshot() : []);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Property 12 — Mentions route only to the targeted agent
// ---------------------------------------------------------------------------

describe('message bus — mention routing', () => {
  // **Feature: agent-swarm-framework, Property 12: Mentions route only to the targeted agent**
  // Validates: Requirements 4.2
  test('mention enqueues exactly one message on the target and leaves siblings untouched', () => {
    fc.assert(
      fc.property(
        arbAgentSetWithTarget,
        arbUuid as fc.Arbitrary<SessionId>,
        fc.string(),
        ({ agents, target }, sessionId, content) => {
          const bus = createMessageBus({ now: () => 0 });
          for (const a of agents) bus.registerAgent(a);

          const before = snapshotAll(bus, agents);
          const result = bus.mention(target, content, sessionId);

          // Routing succeeded.
          expect(result.ok).toBe(true);

          const after = snapshotAll(bus, agents);
          for (const a of agents) {
            const prev = before.get(a) ?? [];
            const now = after.get(a) ?? [];
            if (a === target) {
              // Target gained exactly one new message at the tail.
              expect(now.length).toBe(prev.length + 1);
              const delivered = now[now.length - 1];
              expect(delivered).toBeDefined();
              expect(delivered?.kind).toBe('mention');
              expect(delivered?.receiver).toBe(target);
              expect(delivered?.sessionId).toBe(sessionId);
            } else {
              // Every non-target queue is byte-for-byte unchanged.
              expect(now).toEqual(prev);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 13 — Mentions are consumed before the next inference step
// ---------------------------------------------------------------------------

describe('agent queue — pre-step mention consumption', () => {
  // **Feature: agent-swarm-framework, Property 13: Mentions are consumed before the next inference step**
  // Validates: Requirements 4.3
  test('step() drains the mention queue before invoking the inference callback', async () => {
    // Generate a queue pre-loaded with some mentions plus a primary input;
    // assert that by the time inference is called the queue is empty and
    // the inference callback receives every queued mention in arrival order.
    const arbMention = fc.record({
      sender: arbAgentName,
      receiver: arbAgentName,
      sessionId: arbUuid as fc.Arbitrary<SessionId>,
      kind: fc.constant('mention' as const),
      payload: fc.record({ content: fc.string() }),
      timestamp: fc.integer({ min: 0, max: 1_000_000 }),
    });

    await fc.assert(
      fc.asyncProperty(
        arbAgentName,
        fc.array(arbMention, { minLength: 0, maxLength: 6 }),
        fc.string(),
        async (name, mentions, primaryInput) => {
          const queue = new AgentQueue(name);
          for (const m of mentions) queue.enqueue(m);

          let queueSizeAtInferenceCall = -1;
          let receivedMentions: readonly SwarmMessage[] = [];
          const step = createAgentStep<string, void>(queue, async (input, ms) => {
            queueSizeAtInferenceCall = queue.size();
            receivedMentions = ms;
            expect(input).toBe(primaryInput);
          });

          await step(primaryInput);

          // 4.3 — queue is empty BEFORE inference observes anything.
          expect(queueSizeAtInferenceCall).toBe(0);
          // Every queued mention reached the inference call, in order.
          expect(receivedMentions).toEqual(mentions);
          // Queue stays empty afterwards.
          expect(queue.size()).toBe(0);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 14 — Invalid mentions are rejected without side effects
// ---------------------------------------------------------------------------

describe('message bus — invalid mentions', () => {
  // **Feature: agent-swarm-framework, Property 14: Invalid mentions are rejected without side effects**
  // Validates: Requirements 4.4
  test('mentioning an unregistered agent returns not_found and leaves every queue unchanged', () => {
    // Build a registered set, then sample a target that is GUARANTEED not
    // to be in that set by appending a sentinel suffix.
    const arbScenario = fc
      .uniqueArray(arbAgentName, { minLength: 0, maxLength: 6, selector: (n) => n })
      .chain((registered) =>
        fc.record({
          registered: fc.constant(registered),
          missingTarget: arbAgentName.map((n) => {
            // Synthesize a name that cannot collide with `registered`.
            let candidate = `${n}_z`;
            while (registered.includes(candidate)) candidate = `${candidate}z`;
            return candidate as AgentName;
          }),
        }),
      );

    fc.assert(
      fc.property(
        arbScenario,
        arbUuid as fc.Arbitrary<SessionId>,
        fc.string(),
        ({ registered, missingTarget }, sessionId, content) => {
          const bus = createMessageBus({ now: () => 0 });
          for (const a of registered) bus.registerAgent(a);

          // Also subscribe to `mention` events: a rejected mention must
          // not even reach pub/sub subscribers.
          let subscriberHits = 0;
          bus.subscribe({ kind: 'mention' }, () => {
            subscriberHits += 1;
          });

          const before = snapshotAll(bus, registered);
          const result = bus.mention(missingTarget, content, sessionId);

          // 4.4 — typed `not_found` error referencing the missing target.
          expect(result.ok).toBe(false);
          if (!result.ok) {
            expect(result.error.kind).toBe('not_found');
            expect(result.error.target).toBe(missingTarget);
          }

          // No pub/sub side effects.
          expect(subscriberHits).toBe(0);
          // Every existing queue is byte-for-byte unchanged.
          const after = snapshotAll(bus, registered);
          for (const a of registered) {
            expect(after.get(a)).toEqual(before.get(a));
          }
          // The missing target did not get a queue created on the failure path.
          expect(bus.getQueue(missingTarget)).toBeUndefined();
        },
      ),
      { numRuns: 200 },
    );
  });
});
