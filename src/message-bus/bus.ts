/**
 * In-process `MessageBus` implementation.
 *
 * Responsibilities (from design.md §Components and Interfaces and
 * Requirements 4.2 / 4.4):
 *
 *  1. **publish / subscribe** — generic pub/sub that delivers any
 *     `SwarmMessage` to every matching subscriber.
 *  2. **mention** — route a `@<AgentName>` message exclusively to the
 *     target agent's input queue. If the target is not registered the
 *     bus returns a `not_found` error and leaves *every* queue
 *     byte-for-byte unchanged (Property 14).
 *
 * The bus owns the `AgentQueue` instances of locally-registered agents
 * so the orchestration engine can hand a queue to each agent's `step()`
 * wrapper. Cross-device routing is layered on top in Task 13 by an
 * additional subscriber that ferries messages over the Bridge.
 *
 * Validates: Requirements 4.2, 4.4
 */

import type { AgentName, SessionId, SwarmMessage } from '../shared/types';
import { AgentQueue } from './agent-queue';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Filter predicate applied at subscribe time. A subscriber receives a
 * message only when every populated field of its filter matches.
 */
export interface MessageFilter {
  sender?: AgentName;
  receiver?: AgentName;
  sessionId?: SessionId;
  kind?: SwarmMessage['kind'];
  /** Custom predicate evaluated last; takes precedence on `false`. */
  predicate?: (msg: SwarmMessage) => boolean;
}

export type Unsubscribe = () => void;

export type MentionResult =
  | { ok: true }
  | { ok: false; error: { kind: 'not_found'; target: AgentName } };

/** Public surface of the message bus. */
export interface MessageBus {
  publish(msg: SwarmMessage): void;
  subscribe(filter: MessageFilter, handler: (msg: SwarmMessage) => void): Unsubscribe;
  /**
   * Send a user `@<target>` message to the agent named `target`.
   * Returns `{ ok: false, error: { kind: 'not_found' } }` if no agent
   * with that name is registered. **No side effects** are produced on
   * the failure path (Requirement 4.4 / Property 14).
   */
  mention(target: AgentName, content: string, sessionId: SessionId): MentionResult;

  // -- Agent registration helpers -----------------------------------------

  /** Register a queue for the given agent name and return it. */
  registerAgent(name: AgentName): AgentQueue;
  /** Drop the queue for an agent (idempotent). */
  unregisterAgent(name: AgentName): void;
  /** Look up an agent's queue, or `undefined` if not registered. */
  getQueue(name: AgentName): AgentQueue | undefined;
  /** Snapshot of every registered agent name. */
  listAgents(): readonly AgentName[];
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface Subscription {
  filter: MessageFilter;
  handler: (msg: SwarmMessage) => void;
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export interface CreateMessageBusOptions {
  /**
   * Source of monotonic-ish wall-clock timestamps used when the bus
   * synthesizes a `SwarmMessage` from {@link MessageBus.mention}.
   * Defaults to `Date.now`. Injectable so property tests can stay
   * deterministic.
   */
  now?: () => number;
}

/**
 * Construct an in-process `MessageBus`. Each instance owns its own
 * registry, queues, and subscription list — instances do not share
 * state, so tests can spin up isolated buses cheaply.
 */
export function createMessageBus(options: CreateMessageBusOptions = {}): MessageBus {
  const now = options.now ?? Date.now;
  const queues = new Map<AgentName, AgentQueue>();
  const subscriptions = new Set<Subscription>();

  const dispatch = (msg: SwarmMessage): void => {
    // Iterate over a snapshot so `subscribe` / `unsubscribe` calls that
    // happen inside a handler do not perturb the in-flight delivery.
    for (const sub of [...subscriptions]) {
      if (matches(sub.filter, msg)) {
        try {
          sub.handler(msg);
        } catch {
          // Subscribers must not be able to break the bus for siblings;
          // swallow errors here. Future task: surface to telemetry.
        }
      }
    }
  };

  return {
    publish(msg: SwarmMessage): void {
      dispatch(msg);
    },

    subscribe(filter, handler): Unsubscribe {
      const sub: Subscription = { filter, handler };
      subscriptions.add(sub);
      return () => {
        subscriptions.delete(sub);
      };
    },

    mention(target, content, sessionId): MentionResult {
      // ---- Pre-flight check: NO mutations until target is confirmed. ----
      const queue = queues.get(target);
      if (queue === undefined) {
        return { ok: false, error: { kind: 'not_found', target } };
      }

      const msg: SwarmMessage = {
        sender: '@user',
        receiver: target,
        sessionId,
        kind: 'mention',
        payload: { content },
        timestamp: now(),
      };

      // Side effects (in order): enqueue on the recipient, then notify
      // pub/sub subscribers. Both are observable via `getQueue` /
      // `subscribe` so tests can assert exactly-once delivery.
      queue.enqueue(msg);
      dispatch(msg);
      return { ok: true };
    },

    registerAgent(name: AgentName): AgentQueue {
      const existing = queues.get(name);
      if (existing !== undefined) return existing;
      const created = new AgentQueue(name);
      queues.set(name, created);
      return created;
    },

    unregisterAgent(name: AgentName): void {
      queues.delete(name);
    },

    getQueue(name: AgentName): AgentQueue | undefined {
      return queues.get(name);
    },

    listAgents(): readonly AgentName[] {
      return [...queues.keys()];
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function matches(filter: MessageFilter, msg: SwarmMessage): boolean {
  if (filter.sender !== undefined && filter.sender !== msg.sender) return false;
  if (filter.receiver !== undefined && filter.receiver !== msg.receiver) return false;
  if (filter.sessionId !== undefined && filter.sessionId !== msg.sessionId) return false;
  if (filter.kind !== undefined && filter.kind !== msg.kind) return false;
  if (filter.predicate !== undefined && !filter.predicate(msg)) return false;
  return true;
}
