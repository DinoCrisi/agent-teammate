/**
 * Property tests for the visualization model derivation (tasks 11.3 — 11.5).
 *
 * Each test is annotated with the design-document property number it
 * realizes, plus the requirement clauses it ultimately validates.
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { TaskStatus, type AgentName, type SwarmMessage } from '../shared/types';
import { arbAgentName, arbSwarmMessage } from '../shared/protocol/arbitraries';
import { createMessageBus } from '../message-bus';
import {
  agentStatusFromSession,
  deriveVisualizationModel,
  type VisNodeStatus,
  type VisualizationParticle,
} from './model';
import { ParticleStore, bindBusToStore } from './particles';
import {
  arbActiveSessionWithAgents,
  arbIdleSessionWithAgents,
  arbSessionWithAgents,
} from './arbitraries';

// ---------------------------------------------------------------------------
// 11.3 — Property 22: Visualization model mirrors session state
// ---------------------------------------------------------------------------

describe('visualization — model mirrors session state', () => {
  // **Feature: agent-swarm-framework, Property 22: Visualization model mirrors session state**
  // Validates: Requirements 8.1, 8.2
  test('node count = agent count, edge count = active flows, status matches mapping', () => {
    fc.assert(
      fc.property(
        arbSessionWithAgents,
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 8 }),
            from: arbAgentName,
            to: arbAgentName,
            startedAt: fc.integer({ min: 0, max: 1_000_000 }),
          }),
          { maxLength: 6 },
        ),
        ({ session, agents }, rawParticles) => {
          // Particles use distinct ids so deriveEdges can dedup deterministically.
          const particles: VisualizationParticle[] = rawParticles.map((p, i) => ({
            id: `${p.id}-${i}`,
            from: p.from,
            to: p.to,
            startedAt: p.startedAt,
          }));

          const model = deriveVisualizationModel({
            session,
            agents,
            particles,
            width: 600,
            height: 400,
          });

          // -- Node count equals the unique agent count. --
          const uniqueAgents = Array.from(new Set(agents));
          expect(model.nodes.length).toBe(uniqueAgents.length);

          // -- Per-agent status equals the documented mapping. --
          for (const node of model.nodes) {
            const expected: VisNodeStatus = agentStatusFromSession(
              node.id,
              session,
            );
            expect(node.status).toBe(expected);
          }

          // -- Edge count equals the number of distinct (from,to) pairs. --
          const expectedPairs = new Set(particles.map((p) => `${p.from}\u0000${p.to}`));
          expect(model.edges.length).toBe(expectedPairs.size);

          // -- Edge counts sum to particle count. --
          const totalEdgeCount = model.edges.reduce((acc, e) => acc + e.count, 0);
          expect(totalEdgeCount).toBe(particles.length);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// 11.4 — Property 23: Message publication adds a particle to the visualization
// ---------------------------------------------------------------------------

describe('visualization — message publication spawns a particle', () => {
  // **Feature: agent-swarm-framework, Property 23: Message publication adds a particle to the visualization**
  // Validates: Requirements 8.3
  test('every published message produces exactly one new particle whose endpoints match', () => {
    fc.assert(
      fc.property(fc.array(arbSwarmMessage, { maxLength: 8 }), (messages) => {
        const bus = createMessageBus({ now: () => 0 });
        const store = new ParticleStore({ lifetimeMs: 60_000 });
        const unsubscribe = bindBusToStore(bus, store);

        let published = 0;
        for (const msg of messages) {
          const before = store.size();
          bus.publish(msg satisfies SwarmMessage);
          published += 1;

          // Exactly one new particle landed in the store.
          expect(store.size()).toBe(before + 1);

          // The newest particle's endpoints match the message.
          const particles = store.list();
          const newest = particles[particles.length - 1];
          expect(newest).toBeDefined();
          expect(newest!.from).toBe(msg.sender);
          expect(newest!.to).toBe(msg.receiver);
        }

        // After the full sequence, total count equals total publications.
        expect(store.size()).toBe(published);
        unsubscribe();
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// 11.5 — Property 24: Idle mode when no active tasks exist
// ---------------------------------------------------------------------------

describe('visualization — idle vs active mode', () => {
  // **Feature: agent-swarm-framework, Property 24: Idle mode when no active tasks exist**
  // Validates: Requirements 8.4
  test('mode === "idle" iff every task is in {approved, unassigned}', () => {
    // Forward direction: every-idle session ⇒ mode === 'idle'.
    fc.assert(
      fc.property(arbIdleSessionWithAgents, ({ session, agents }) => {
        const model = deriveVisualizationModel({
          session,
          agents,
          particles: [],
        });
        expect(model.mode).toBe('idle');
      }),
      { numRuns: 100 },
    );

    // Reverse direction: any non-idle task ⇒ mode === 'active'.
    fc.assert(
      fc.property(arbActiveSessionWithAgents, ({ session, agents }) => {
        // Sanity-check the generator actually injected a non-idle task.
        const hasNonIdle = session.tasks.some(
          (t) =>
            t.status !== TaskStatus.Approved &&
            t.status !== TaskStatus.Unassigned,
        );
        expect(hasNonIdle).toBe(true);

        const model = deriveVisualizationModel({
          session,
          agents,
          particles: [],
        });
        expect(model.mode).toBe('active');
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Sanity helper used implicitly above; keeps the import tree honest.
// ---------------------------------------------------------------------------

void agentStatusFromSession; // eslint-disable-line @typescript-eslint/no-unused-expressions
void (null as AgentName | null);
