/**
 * fast-check arbitraries for adapter-related property tests.
 *
 * These generators are shared by the test suites for tasks 7.4 – 7.7
 * (registry contract, output schema, error normalization, auto-register).
 */

import fc from 'fast-check';
import { arbAgentName, arbUuid } from '../shared/protocol/arbitraries';
import type { AgentName, PlatformId, SessionId, TaskId } from '../shared/types';
import type {
  AgentCapabilities,
  AgentContextItem,
  AgentInput,
  AgentOutput,
} from './types';

/** Platform identifier — printable, non-empty. */
export const arbPlatformId: fc.Arbitrary<PlatformId> = fc
  .string({ minLength: 1, maxLength: 16 })
  .filter((s) => s.trim().length > 0)
  .map((s) => s.replace(/[\s]/g, '_'));

/** Skill index entry used in `skill_index` context items. */
const arbSkillIndexEntry = fc.record({
  id: fc.string({ minLength: 1, maxLength: 12 }),
  name: fc.string({ minLength: 1, maxLength: 12 }),
  description: fc.string({ maxLength: 32 }),
});

/** Artifact used in `prior_artifact` and `artifact` outputs. */
const arbArtifact = fc.record({
  content: fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.array(fc.integer())),
  log: fc.string({ maxLength: 32 }),
  tokensUsed: fc.integer({ min: 0, max: 1_000_000 }),
});

/** A single context item — every variant of `AgentContextItem` is sampled. */
export const arbAgentContextItem: fc.Arbitrary<AgentContextItem> = fc.oneof(
  fc.record({
    kind: fc.constant('skill_index' as const),
    entries: fc.array(arbSkillIndexEntry, { maxLength: 4 }),
  }),
  fc.record({
    kind: fc.constant('skill_body' as const),
    id: fc.string({ minLength: 1, maxLength: 12 }),
    body: fc.string({ maxLength: 64 }),
  }),
  fc.record({
    kind: fc.constant('mention' as const),
    from: arbAgentName as fc.Arbitrary<AgentName>,
    text: fc.string({ maxLength: 32 }),
  }),
  fc.record({
    kind: fc.constant('prior_artifact' as const),
    artifact: arbArtifact,
  }),
  fc.record({
    kind: fc.constant('system' as const),
    text: fc.string({ maxLength: 32 }),
  }),
);

/** A valid `AgentInput`. */
export const arbAgentInput: fc.Arbitrary<AgentInput> = fc.record({
  sessionId: arbUuid as fc.Arbitrary<SessionId>,
  taskId: fc.string({ minLength: 1, maxLength: 16 }) as fc.Arbitrary<TaskId>,
  prompt: fc.string({ minLength: 1, maxLength: 64 }),
  context: fc.array(arbAgentContextItem, { maxLength: 4 }),
});

/** A valid `AgentOutput` — every variant of the discriminated union is sampled. */
export const arbAgentOutput: fc.Arbitrary<AgentOutput> = fc.oneof(
  fc.record({
    kind: fc.constant('text_delta' as const),
    text: fc.string({ maxLength: 32 }),
  }),
  fc.record({
    kind: fc.constant('tool_call' as const),
    callId: fc.string({ minLength: 1, maxLength: 12 }),
    name: fc.string({ minLength: 1, maxLength: 12 }),
    arguments: fc.oneof(fc.constant(null), fc.string(), fc.integer(), fc.array(fc.integer())),
  }),
  fc.record({
    kind: fc.constant('tool_result' as const),
    callId: fc.string({ minLength: 1, maxLength: 12 }),
    result: fc.oneof(fc.constant(null), fc.string(), fc.integer()),
  }),
  fc.record({
    kind: fc.constant('artifact' as const),
    artifact: arbArtifact,
  }),
  fc.record({
    kind: fc.constant('status' as const),
    status: fc.constantFrom('started' as const, 'thinking' as const, 'completed' as const),
  }),
);

/** A valid `AgentCapabilities` object. */
export const arbAgentCapabilities = (
  platform: PlatformId,
): fc.Arbitrary<AgentCapabilities> =>
  fc.record({
    platform: fc.constant(platform),
    supportsStreaming: fc.boolean(),
    supportsTools: fc.boolean(),
    supportsSkills: fc.boolean(),
    models: fc.array(fc.string({ minLength: 1, maxLength: 8 }), { maxLength: 4 }),
  });
