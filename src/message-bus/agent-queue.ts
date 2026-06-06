/**
 * Per-agent input queue and a `step()` wrapper that consumes pending
 * mentions before any inference call.
 *
 * The queue is intentionally minimal — a FIFO buffer of `SwarmMessage`s
 * — but expose a few accessors (`peek`, `size`, `snapshot`) that make it
 * directly observable from property tests, including the byte-for-byte
 * "no side effects" invariants demanded by Requirements 4.4.
 *
 * Validates: Requirements 4.3
 */

import type { AgentName, SwarmMessage } from '../shared/types';

/**
 * FIFO mailbox that owns the messages targeted at a single agent.
 *
 * Mutation only happens through `enqueue` / `dequeue` / `drainAll`; the
 * `snapshot` view returns a defensive copy so callers cannot reach into
 * the internal buffer.
 */
export class AgentQueue {
  private readonly buffer: SwarmMessage[] = [];

  constructor(public readonly name: AgentName) {}

  enqueue(msg: SwarmMessage): void {
    this.buffer.push(msg);
  }

  dequeue(): SwarmMessage | undefined {
    return this.buffer.shift();
  }

  peek(): SwarmMessage | undefined {
    return this.buffer[0];
  }

  size(): number {
    return this.buffer.length;
  }

  isEmpty(): boolean {
    return this.buffer.length === 0;
  }

  /**
   * Remove and return every queued message in arrival order. Used by
   * `createAgentStep` to drain the mention queue before inference.
   */
  drainAll(): SwarmMessage[] {
    const all = this.buffer.slice();
    this.buffer.length = 0;
    return all;
  }

  /** Defensive copy of the current queue for inspection / assertions. */
  snapshot(): readonly SwarmMessage[] {
    return this.buffer.slice();
  }
}

/**
 * Inference function: receives the agent's primary input plus any
 * mentions drained from its mailbox at the start of the step.
 */
export type InferenceFn<I, O> = (
  input: I,
  mentions: readonly SwarmMessage[],
) => Promise<O>;

/**
 * Build a `step()` callable for an agent. The wrapper drains the agent's
 * mention queue **before** invoking `inference`, so the inference call
 * always observes an empty queue and receives the pending mentions as a
 * dedicated argument.
 *
 * This is the operational form of the contract in Requirement 4.3:
 *   "WHEN 一条 @ 消息被路由至目标智能体, THE 目标智能体 SHALL 在其当前
 *    Task Node 的下一个推理步骤前读取该消息。"
 *
 * Validates: Requirements 4.3
 */
export function createAgentStep<I, O>(
  queue: AgentQueue,
  inference: InferenceFn<I, O>,
): (input: I) => Promise<O> {
  return async (input) => {
    const mentions = queue.drainAll();
    return inference(input, mentions);
  };
}
