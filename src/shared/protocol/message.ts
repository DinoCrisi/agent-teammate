/**
 * Collaboration message protocol — `parse` and `print` pure functions.
 *
 * Implements the EBNF declared in design.md §Architecture > 协作消息语法.
 *
 *   Message      ::= '{' Field (',' Field)* '}'
 *   Field        ::= 'sender'     ':' AgentName
 *                 |  'receiver'   ':' AgentName
 *                 |  'session_id' ':' Uuid
 *                 |  'kind'       ':' Kind
 *                 |  'payload'    ':' JsonValue
 *                 |  'timestamp'  ':' Integer
 *   AgentName    ::= '"' '@' [A-Za-z0-9_\-]+ '"'
 *   Kind         ::= '"' ('task_dispatch'|'artifact_submit'|'mention'|'review'|'status') '"'
 *   Uuid         ::= '"' [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12} '"'
 *   JsonValue    ::= standard JSON value
 *   Integer      ::= JSON integer
 *
 * Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5
 */

import type { AgentName, MessageKind, SessionId, SwarmMessage } from '../types';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Returned by {@link parse} when the input string does not conform to the
 * collaboration message grammar. `parse` never throws.
 */
export interface ParseError {
  readonly kind: 'parse_error';
  readonly message: string;
  /** Zero-based byte offset into the input string at which the error was detected. */
  readonly position: number;
}

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ParseError };

// ---------------------------------------------------------------------------
// Grammar constants
// ---------------------------------------------------------------------------

const VALID_KINDS: readonly MessageKind[] = [
  'task_dispatch',
  'artifact_submit',
  'mention',
  'review',
  'status',
] as const;

const KIND_SET: ReadonlySet<string> = new Set<string>(VALID_KINDS);

/** AgentName: `@` followed by 1+ ASCII word/dash characters. */
const AGENT_NAME_RE = /^@[A-Za-z0-9_-]+$/;

/** Lower-case canonical UUID (any version). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Wire field names, in canonical printing order. */
const FIELD_SENDER = 'sender';
const FIELD_RECEIVER = 'receiver';
const FIELD_SESSION_ID = 'session_id';
const FIELD_KIND = 'kind';
const FIELD_PAYLOAD = 'payload';
const FIELD_TIMESTAMP = 'timestamp';

const REQUIRED_FIELDS = [
  FIELD_SENDER,
  FIELD_RECEIVER,
  FIELD_SESSION_ID,
  FIELD_KIND,
  FIELD_PAYLOAD,
  FIELD_TIMESTAMP,
] as const;

// ---------------------------------------------------------------------------
// Pretty printer
// ---------------------------------------------------------------------------

/**
 * Serialize a {@link SwarmMessage} to its canonical wire string.
 *
 * Field order is fixed (sender, receiver, session_id, kind, payload,
 * timestamp) so that printing is deterministic and reproducible.
 *
 * Validates: Requirements 7.1, 7.3
 */
export function print(m: SwarmMessage): string {
  // Build with explicit insertion order; JSON.stringify preserves it.
  const wire: Record<string, unknown> = {
    [FIELD_SENDER]: m.sender,
    [FIELD_RECEIVER]: m.receiver,
    [FIELD_SESSION_ID]: m.sessionId,
    [FIELD_KIND]: m.kind,
    [FIELD_PAYLOAD]: m.payload,
    [FIELD_TIMESTAMP]: m.timestamp,
  };
  return JSON.stringify(wire);
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parse a wire string into a {@link SwarmMessage}.
 *
 * Returns a {@link ParseError} carrying a non-negative position rather than
 * throwing, so that callers can propagate failures uniformly.
 *
 * Validates: Requirements 7.2, 7.4, 7.5
 */
export function parse(s: string): ParseResult<SwarmMessage> {
  // 1. JSON-level parse with position recovery.
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch (err) {
    return fail('invalid JSON syntax', extractJsonPosition(err, s));
  }

  // 2. Top-level shape check.
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail('expected JSON object at top level', 0);
  }
  const obj = raw as Record<string, unknown>;

  // 3. Required-field presence check (in canonical order so the position
  //    we report points at the first offender).
  for (const field of REQUIRED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(obj, field)) {
      return fail(`missing required field: ${field}`, 0);
    }
  }

  // 4. Reject unknown fields — the grammar enumerates exactly six.
  for (const key of Object.keys(obj)) {
    if (!REQUIRED_FIELDS.includes(key as (typeof REQUIRED_FIELDS)[number])) {
      return fail(`unknown field: ${key}`, locateField(s, key));
    }
  }

  // 5. Per-field validation against the EBNF.
  const sender = obj[FIELD_SENDER];
  if (typeof sender !== 'string' || !AGENT_NAME_RE.test(sender)) {
    return fail('invalid sender (expected "@<word>")', locateField(s, FIELD_SENDER));
  }

  const receiver = obj[FIELD_RECEIVER];
  if (typeof receiver !== 'string' || !AGENT_NAME_RE.test(receiver)) {
    return fail('invalid receiver (expected "@<word>")', locateField(s, FIELD_RECEIVER));
  }

  const sessionId = obj[FIELD_SESSION_ID];
  if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId)) {
    return fail('invalid session_id (expected lowercase UUID)', locateField(s, FIELD_SESSION_ID));
  }

  const kind = obj[FIELD_KIND];
  if (typeof kind !== 'string' || !KIND_SET.has(kind)) {
    return fail(
      `invalid kind (expected one of: ${VALID_KINDS.join(', ')})`,
      locateField(s, FIELD_KIND),
    );
  }

  const timestamp = obj[FIELD_TIMESTAMP];
  if (typeof timestamp !== 'number' || !Number.isInteger(timestamp)) {
    return fail('invalid timestamp (expected integer)', locateField(s, FIELD_TIMESTAMP));
  }

  // payload is `JsonValue` — already validated by JSON.parse above.
  const payload = obj[FIELD_PAYLOAD];

  return {
    ok: true,
    value: {
      sender: sender as AgentName,
      receiver: receiver as AgentName,
      sessionId: sessionId as SessionId,
      kind: kind as MessageKind,
      payload,
      timestamp,
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fail(message: string, position: number): ParseResult<never> {
  // Clamp to [0, +∞) — the spec promises a non-negative integer.
  const safe = Number.isFinite(position) && position >= 0 ? Math.floor(position) : 0;
  return { ok: false, error: { kind: 'parse_error', message, position: safe } };
}

/**
 * Heuristically locate the start of a field's quoted key in the raw input.
 * Falls back to 0 (start of input) if the key cannot be found verbatim.
 */
function locateField(s: string, field: string): number {
  const needle = `"${field}"`;
  const idx = s.indexOf(needle);
  return idx >= 0 ? idx : 0;
}

/**
 * Extract a byte offset from a {@link SyntaxError} thrown by `JSON.parse`.
 *
 * Different JS engines format the message slightly differently — V8 emits
 * `... at position N`, SpiderMonkey emits `at line L column C`. We try the
 * common forms and clamp to the input length on failure.
 */
function extractJsonPosition(err: unknown, s: string): number {
  if (err instanceof SyntaxError && typeof err.message === 'string') {
    const byPos = /position\s+(\d+)/i.exec(err.message);
    if (byPos && byPos[1] !== undefined) {
      const n = Number.parseInt(byPos[1], 10);
      if (Number.isFinite(n) && n >= 0) return Math.min(n, s.length);
    }
    const byLineCol = /line\s+(\d+)\s+column\s+(\d+)/i.exec(err.message);
    if (byLineCol && byLineCol[1] !== undefined && byLineCol[2] !== undefined) {
      return lineColumnToOffset(s, Number.parseInt(byLineCol[1], 10), Number.parseInt(byLineCol[2], 10));
    }
  }
  return 0;
}

function lineColumnToOffset(s: string, line: number, column: number): number {
  let offset = 0;
  let currentLine = 1;
  while (currentLine < line && offset < s.length) {
    if (s.charCodeAt(offset) === 0x0a /* \n */) currentLine += 1;
    offset += 1;
  }
  // column is 1-based
  return Math.min(offset + Math.max(0, column - 1), s.length);
}
