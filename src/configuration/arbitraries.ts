/**
 * fast-check arbitraries for agent configuration documents.
 *
 * Used by the property tests for the configuration round-trip and the
 * schema rejection paths (tasks 4.3 and 4.4). The generator produces
 * *valid* `AgentConfig` values — i.e. ones that pass
 * `validateAgentConfigArray` — so that `serialize` / `deserialize`
 * round-trip cleanly.
 *
 * Coverage notes (Requirement 6.3 — round-trip across the input space):
 *   - empty `skills` and `plugins` lists, as well as longer ones
 *   - empty optional persona / api strings (the schema only enforces
 *     non-emptiness for `id`, `name`, and `platform`)
 *   - long system prompts, including multi-line content
 *   - Unicode names, descriptions, prompts, and tags
 *
 * Validates: Requirements 6.3
 */

import fc from 'fast-check';
import type { AgentApi, AgentConfig, AgentPersona } from '../shared/types';

/**
 * A "free-form" string that may include Unicode (CJK, emoji, combining
 * marks) and embedded whitespace / newlines. Bounded length keeps test
 * runs reasonable.
 */
const arbFreeformString = fc.oneof(
  fc.string({ maxLength: 32 }),
  fc.fullUnicodeString({ maxLength: 32 }),
);

/**
 * Same as {@link arbFreeformString} but guaranteed non-empty. Used for
 * the schema-required identifier fields (`id`, `name`, `platform`).
 */
const arbNonEmptyFreeformString = fc.oneof(
  fc.string({ minLength: 1, maxLength: 32 }),
  fc.fullUnicodeString({ minLength: 1, maxLength: 32 }),
);

/** Multi-line prompt arbitrary — exercises whitespace handling. */
const arbSystemPrompt = fc.oneof(
  arbFreeformString,
  fc
    .array(arbFreeformString, { minLength: 0, maxLength: 6 })
    .map((lines) => lines.join('\n')),
);

const arbTagList = fc.array(arbFreeformString, { maxLength: 6 });

const arbPersona: fc.Arbitrary<AgentPersona> = fc.record({
  systemPrompt: arbSystemPrompt,
  description: arbFreeformString,
  tags: arbTagList,
});

const arbApi: fc.Arbitrary<AgentApi> = fc.record({
  baseUrl: arbFreeformString,
  apiKey: arbFreeformString,
  model: arbFreeformString,
});

const arbIdList = fc.array(arbFreeformString, { maxLength: 8 });

/**
 * Top-level arbitrary for a single `AgentConfig`. Stable key order is
 * enforced by `serialize`; the arbitrary itself does not need to mirror
 * it.
 */
export const arbAgentConfig: fc.Arbitrary<AgentConfig> = fc.record({
  id: arbNonEmptyFreeformString,
  name: arbNonEmptyFreeformString,
  platform: arbNonEmptyFreeformString,
  persona: arbPersona,
  api: arbApi,
  skills: arbIdList,
  plugins: arbIdList,
});

/** Convenience: a list of agent configs, including the empty list. */
export const arbAgentConfigArray: fc.Arbitrary<AgentConfig[]> = fc.array(arbAgentConfig, {
  maxLength: 5,
});
