/**
 * `AgentAdapter` contract and the platform-independent input / output
 * schema every adapter must satisfy.
 *
 * Implements:
 *   - Requirement 5.1 — adapter interface with `sendMessage`,
 *     `receiveResponse`, `getCapabilities`.
 *   - Requirement 5.3 — adapter responses use a unified, platform-
 *     independent shape ({@link AgentOutput}).
 *   - Requirement 5.4 — adapter errors are normalized to
 *     {@link AdapterError} carrying the original cause.
 *
 * Concrete adapters and the registry are added in tasks 7.2 / 7.3.
 *
 * Validates: Requirements 5.1, 5.3
 */

import type {
  AgentName,
  Artifact,
  PlatformId,
  SessionId,
  SkillId,
  SkillIndexEntry,
  TaskId,
} from '../shared/types';

export type { PlatformId };

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

/**
 * Supplementary content the orchestrator injects alongside the primary
 * prompt. Each variant is a discriminated tag the adapter can map onto
 * its native prompt format.
 *
 * The kinds are fixed by spec to keep the contract platform-independent:
 *   - `skill_index` — Skill Index for progressive disclosure (Req 9.3).
 *   - `skill_body` — full SKILL.md body of a selected Skill (Req 9.4).
 *   - `mention` — queued user @ mention drained before the next step (Req 4.3).
 *   - `prior_artifact` — predecessor task's artifact, e.g. for review.
 *   - `system` — plain system instruction.
 */
export type AgentContextItem =
  | { readonly kind: 'skill_index'; readonly entries: readonly SkillIndexEntry[] }
  | { readonly kind: 'skill_body'; readonly id: SkillId; readonly body: string }
  | { readonly kind: 'mention'; readonly from: AgentName; readonly text: string }
  | { readonly kind: 'prior_artifact'; readonly artifact: Artifact }
  | { readonly kind: 'system'; readonly text: string };

/**
 * Unit of work handed to an adapter. Every input is anchored to a
 * specific session and task so that downstream `AgentOutput`s can be
 * correlated back to the orchestration state machine.
 */
export interface AgentInput {
  readonly sessionId: SessionId;
  readonly taskId: TaskId;
  /** Primary instruction the agent should act on. Non-empty by convention. */
  readonly prompt: string;
  /** Supplementary context (skills, mentions, prior artifacts, system msgs). */
  readonly context: readonly AgentContextItem[];
  /** Platform-specific override bag (model name, temperature, etc.). */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

/**
 * Streamed unit of agent output. The discriminator `kind` is the one
 * platform-independent invariant Property 16 asserts.
 *
 * Variants:
 *   - `text_delta` — incremental natural-language output (chat tokens).
 *   - `tool_call` — adapter intends to invoke a registered tool/plugin.
 *   - `tool_result` — result of a previously emitted `tool_call`.
 *   - `artifact` — terminal output of the task (Req 2.2).
 *   - `status` — coarse lifecycle marker (`started`, `thinking`, `completed`).
 *
 * Each variant carries only platform-neutral data; adapter implementations
 * are responsible for mapping their native event streams onto these tags.
 */
export type AgentOutput =
  | { readonly kind: 'text_delta'; readonly text: string }
  | {
      readonly kind: 'tool_call';
      readonly callId: string;
      readonly name: string;
      readonly arguments: unknown;
    }
  | { readonly kind: 'tool_result'; readonly callId: string; readonly result: unknown }
  | { readonly kind: 'artifact'; readonly artifact: Artifact }
  | { readonly kind: 'status'; readonly status: AgentStatus };

/** Coarse lifecycle status emitted between substantive outputs. */
export type AgentStatus = 'started' | 'thinking' | 'completed';

/** All `AgentOutput` discriminator values, in declaration order. */
export const AGENT_OUTPUT_KINDS = [
  'text_delta',
  'tool_call',
  'tool_result',
  'artifact',
  'status',
] as const;

/** Allowed values for `status.status`. */
export const AGENT_STATUSES: readonly AgentStatus[] = ['started', 'thinking', 'completed'];

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

/**
 * Platform-neutral capability descriptor returned by
 * {@link AgentAdapter.getCapabilities}. The orchestration engine reads
 * this to decide whether an adapter can host a given task (e.g. Skill
 * execution requires `supportsSkills`).
 */
export interface AgentCapabilities {
  readonly platform: PlatformId;
  readonly supportsStreaming: boolean;
  readonly supportsTools: boolean;
  readonly supportsSkills: boolean;
  /** Soft upper bound on prompt size; absent when the adapter is open-ended. */
  readonly maxContextTokens?: number;
  /** Concrete model identifiers the adapter can serve. Possibly empty. */
  readonly models: readonly string[];
}

// ---------------------------------------------------------------------------
// Adapter contract (Requirement 5.1)
// ---------------------------------------------------------------------------

/**
 * Uniform façade in front of an external agent platform (Claude Code,
 * Codex, OpenClaw, Hermes, …).
 *
 * The three methods correspond directly to the EARS clauses of
 * Requirement 5.1:
 *   - `sendMessage` (send_message)
 *   - `receiveResponse` (receive_response)
 *   - `getCapabilities` (get_capabilities)
 */
export interface AgentAdapter {
  /** Stable platform identifier, e.g. `'claude-code'`. Must be non-empty. */
  readonly platform: PlatformId;

  /**
   * Submit an input to the underlying platform. Returns once the
   * platform has accepted the request; subsequent results arrive via
   * {@link receiveResponse}.
   *
   * Implementations MUST translate any thrown error into
   * {@link AdapterError} (Requirement 5.4) — typically by wrapping it in
   * {@link normalizeAdapterError}.
   */
  sendMessage(input: AgentInput): Promise<void>;

  /**
   * Iterate the platform's response stream as a sequence of
   * platform-independent {@link AgentOutput} events.
   */
  receiveResponse(): AsyncIterable<AgentOutput>;

  /** Static description of what this adapter can do. */
  getCapabilities(): AgentCapabilities;
}

/**
 * Factory function shape for adapter modules under `src/adapters/impl/`.
 *
 * Each implementation file `default-export`s a function of this type;
 * the registry (task 7.2) discovers and instantiates them at startup
 * (Requirement 11.4).
 */
export type AgentAdapterFactory = (config?: Readonly<Record<string, unknown>>) => AgentAdapter;

// ---------------------------------------------------------------------------
// Error normalization (Requirement 5.4)
// ---------------------------------------------------------------------------

/**
 * Internal error type all adapter failures are normalized to. Carries
 * the original cause so callers can inspect the underlying platform
 * error without depending on its shape.
 */
export class AdapterError extends Error {
  public override readonly cause: unknown;
  public readonly platform: PlatformId | undefined;

  public constructor(
    message: string,
    options: { readonly cause?: unknown; readonly platform?: PlatformId } = {},
  ) {
    super(message);
    this.name = 'AdapterError';
    this.cause = options.cause;
    this.platform = options.platform;
  }
}

/**
 * Wrap an arbitrary thrown value as {@link AdapterError}. Idempotent:
 * passing through an existing `AdapterError` returns it unchanged.
 *
 * Adapter implementations should funnel their `try`/`catch` arms through
 * this helper so that Property 17 (`AdapterError.cause` references the
 * original error) holds by construction.
 */
export function normalizeAdapterError(err: unknown, platform?: PlatformId): AdapterError {
  if (err instanceof AdapterError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new AdapterError(message, { cause: err, platform });
}

// ---------------------------------------------------------------------------
// Runtime guards (used by the registry and by Property 16's tests)
// ---------------------------------------------------------------------------

/**
 * Type guard verifying that `value` matches the {@link AgentOutput}
 * discriminated-union schema. The check is structural and platform-
 * independent so that Property 16 can validate any adapter's stream.
 */
export function isAgentOutput(value: unknown): value is AgentOutput {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { kind?: unknown };
  switch (v.kind) {
    case 'text_delta':
      return typeof (value as { text?: unknown }).text === 'string';
    case 'tool_call': {
      const tc = value as { callId?: unknown; name?: unknown; arguments?: unknown };
      return (
        typeof tc.callId === 'string' &&
        typeof tc.name === 'string' &&
        'arguments' in (value as object)
      );
    }
    case 'tool_result': {
      const tr = value as { callId?: unknown; result?: unknown };
      return typeof tr.callId === 'string' && 'result' in (value as object);
    }
    case 'artifact': {
      const a = (value as { artifact?: unknown }).artifact;
      if (typeof a !== 'object' || a === null) return false;
      const art = a as { content?: unknown; log?: unknown; tokensUsed?: unknown };
      return (
        'content' in art &&
        typeof art.log === 'string' &&
        typeof art.tokensUsed === 'number' &&
        Number.isFinite(art.tokensUsed)
      );
    }
    case 'status': {
      const s = (value as { status?: unknown }).status;
      return typeof s === 'string' && (AGENT_STATUSES as readonly string[]).includes(s);
    }
    default:
      return false;
  }
}

/**
 * Type guard verifying that `value` exposes the {@link AgentAdapter}
 * surface described in Requirement 5.1. Used by the registry (task 7.2)
 * and Property 15.
 */
export function isAgentAdapter(value: unknown): value is AgentAdapter {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as {
    platform?: unknown;
    sendMessage?: unknown;
    receiveResponse?: unknown;
    getCapabilities?: unknown;
  };
  return (
    typeof v.platform === 'string' &&
    v.platform.length > 0 &&
    typeof v.sendMessage === 'function' &&
    typeof v.receiveResponse === 'function' &&
    typeof v.getCapabilities === 'function'
  );
}
