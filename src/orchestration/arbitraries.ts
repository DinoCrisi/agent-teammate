/**
 * fast-check arbitraries shared by the orchestration property tests.
 *
 * The generators here mirror the engine's domain types from
 * `src/shared/types.ts` and the port shapes from `./ports.ts`. They are
 * intentionally biased toward the boundaries the engine cares about:
 * empty task lists, single-task sessions, multi-task sessions, plus
 * matched and unmatched `suggestedAgent` values.
 */

import fc from 'fast-check';
import type { AgentId, AgentName, AgentPersona, Artifact } from '../shared/types';
import { arbAgentName, arbUuid } from '../shared/protocol/arbitraries';
import type { TaskTemplate, WorkerPort } from './ports';

/** Persona arbitrary — small but non-trivial. */
const arbPersona: fc.Arbitrary<AgentPersona> = fc.record({
  systemPrompt: fc.string({ maxLength: 24 }),
  description: fc.string({ maxLength: 24 }),
  tags: fc.array(fc.string({ maxLength: 8 }), { maxLength: 4 }),
});

/** Worker arbitrary — name is sampled from `arbAgentName`. */
export const arbWorkerPort = (
  agentNamePool?: fc.Arbitrary<AgentName>,
): fc.Arbitrary<WorkerPort> =>
  fc.record({
    agentId: fc.string({ minLength: 1, maxLength: 12 }) as fc.Arbitrary<AgentId>,
    agentName: agentNamePool ?? arbAgentName,
    persona: arbPersona,
  });

/** Artifact — covers content of varied shapes plus an integer token count. */
export const arbArtifact: fc.Arbitrary<Artifact> = fc.record({
  content: fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.array(fc.integer())),
  log: fc.string({ maxLength: 32 }),
  tokensUsed: fc.integer({ min: 0, max: 1_000_000 }),
});

/**
 * Task template arbitrary. `goal` is non-empty, `input` is JSON-shaped,
 * and `suggestedAgent` is sampled from `agentNames` when provided so
 * dispatch tests can control the match/no-match split deterministically.
 */
export const arbTaskTemplate = (
  agentNames?: fc.Arbitrary<AgentName>,
): fc.Arbitrary<TaskTemplate> =>
  fc.record({
    goal: fc.string({ minLength: 1, maxLength: 24 }),
    input: fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.constant({})),
    suggestedAgent: agentNames ?? arbAgentName,
  });

/**
 * Returns a fresh, deterministic id-generator arbitrary that yields
 * pairwise-distinct ids on every call. Useful when the engine needs to
 * be exercised many times in a single property run.
 */
export function deterministicIdGenerator(prefix = 'id'): () => string {
  let counter = 0;
  return () => {
    counter += 1;
    return `${prefix}-${counter}`;
  };
}

/** A user-request arbitrary — non-empty short string. */
export const arbUserRequest = fc.string({ minLength: 1, maxLength: 32 });

export { arbAgentName, arbUuid };
