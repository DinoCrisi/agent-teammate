/**
 * fast-check arbitraries for the collaboration message protocol.
 *
 * The exported {@link arbSwarmMessage} generates *valid* `SwarmMessage`
 * values — i.e. ones that satisfy the EBNF declared in design.md and are
 * therefore round-trippable through {@link print} / {@link parse}.
 *
 * Coverage:
 * - every `MessageKind` (`task_dispatch`, `artifact_submit`, `mention`,
 *   `review`, `status`)
 * - empty payloads (`null`, `""`, `{}`, `[]`)
 * - nested / deep payloads (recursive arrays + objects, depth > 1)
 * - Unicode (CJK, emoji, combining marks) inside payload strings and keys
 *
 * Note on Unicode in sender / receiver: the EBNF in design.md restricts
 * `AgentName ::= '@' [A-Za-z0-9_\-]+`, so non-ASCII names are *invalid*
 * by spec and would break the round-trip property. Unicode coverage is
 * therefore concentrated in payloads, which the grammar permits to be
 * any JSON value.
 *
 * Validates: Requirements 7.1
 */

import fc from 'fast-check';
import type { SwarmMessage, MessageKind } from '../types';

// ---------------------------------------------------------------------------
// Primitive arbitraries that mirror the grammar
// ---------------------------------------------------------------------------

/**
 * AgentName — `@` followed by 1+ ASCII word/dash characters, per the EBNF
 * `'@' [A-Za-z0-9_\-]+`.
 */
const AGENT_NAME_CHAR = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-',
);

export const arbAgentName = fc
  .array(AGENT_NAME_CHAR, { minLength: 1, maxLength: 24 })
  .map((chars) => `@${chars.join('')}`);

/** UUID — lower-case hex per the EBNF (any version). */
export const arbUuid = fc.uuid().map((u) => u.toLowerCase());

/** All five kinds from the design. */
const ALL_KINDS: readonly MessageKind[] = [
  'task_dispatch',
  'artifact_submit',
  'mention',
  'review',
  'status',
];
export const arbMessageKind: fc.Arbitrary<MessageKind> = fc.constantFrom(...ALL_KINDS);

/** A signed 53-bit integer — JSON-safe. */
export const arbTimestamp = fc.integer({
  min: -Number.MAX_SAFE_INTEGER,
  max: Number.MAX_SAFE_INTEGER,
});

// ---------------------------------------------------------------------------
// Payload arbitraries
// ---------------------------------------------------------------------------

/**
 * Unicode-rich JSON string sampler — covers ASCII, CJK ideographs, emoji,
 * and combining marks.
 */
const arbUnicodeString = fc.oneof(
  fc.string({ maxLength: 16 }),
  fc.fullUnicodeString({ maxLength: 16 }),
);

/**
 * JSON value generator. Built recursively via {@link fc.letrec} so that it
 * exercises both flat and deeply nested payload shapes, plus the empty-
 * collection edge cases called out in the task description.
 */
const arbJsonValue: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  json: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    arbUnicodeString,
    // Empty payloads are explicitly required by the task.
    fc.constant({}),
    fc.constant([]),
    // Nested structures.
    fc.array(tie('json'), { maxLength: 5 }),
    fc.dictionary(arbUnicodeString, tie('json'), { maxKeys: 5 }),
  ),
})).json;

/**
 * Payload arbitrary biased toward boundary cases (null, "", {}, []) to make
 * sure round-trip stays correct on minimal shapes too.
 */
export const arbPayload: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: fc.constant('') },
  { weight: 1, arbitrary: fc.constant({}) },
  { weight: 1, arbitrary: fc.constant([]) },
  { weight: 6, arbitrary: arbJsonValue },
);

// ---------------------------------------------------------------------------
// Top-level message arbitrary
// ---------------------------------------------------------------------------

/**
 * Generates a valid {@link SwarmMessage}. Sender and receiver are sampled
 * independently so they may coincide; the grammar permits this.
 */
export const arbSwarmMessage: fc.Arbitrary<SwarmMessage> = fc.record({
  sender: arbAgentName,
  receiver: arbAgentName,
  sessionId: arbUuid,
  kind: arbMessageKind,
  payload: arbPayload,
  timestamp: arbTimestamp,
});
