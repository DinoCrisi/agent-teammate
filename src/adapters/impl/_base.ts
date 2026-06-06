/**
 * Internal helpers shared by every concrete adapter under `impl/`.
 *
 * The registry's glob loader (`registry.ts`) silently skips modules whose
 * default export is not a function, so it is safe to keep this helper
 * file in the same directory: it has no default export and therefore
 * never registers as an adapter.
 *
 * The two helpers exported from here capture the parts that every
 * platform adapter needs to get right (Property 15, Property 16,
 * Property 17):
 *   - {@link createOutputChannel}: an async-iterable buffer that streams
 *     {@link AgentOutput} values to consumers and supports completion.
 *   - {@link runNormalized}: invoke a transport callback while
 *     funneling thrown values through {@link normalizeAdapterError}.
 */

import {
  AdapterError,
  normalizeAdapterError,
  type AgentOutput,
} from '../types';
import type { PlatformId } from '../../shared/types';

// ---------------------------------------------------------------------------
// Output channel
// ---------------------------------------------------------------------------

export interface OutputChannel {
  /** Push a single output to every active consumer. */
  push(output: AgentOutput): void;
  /** Mark the stream as terminated. Subsequent `push` calls are no-ops. */
  close(): void;
  /**
   * Surface an error to consumers. The error is normalized to
   * {@link AdapterError} (Property 17) before being raised from
   * `for await` loops on {@link iterable}.
   */
  fail(err: unknown, platform?: PlatformId): void;
  /**
   * The async iterable consumers iterate. Calling this multiple times
   * yields independent iterators that each see outputs from the moment
   * they begin iterating onward (live streaming, not replay).
   */
  iterable(): AsyncIterable<AgentOutput>;
}

/**
 * Create a fresh streaming channel. Items pushed before any iterator
 * starts iterating are buffered until consumed; once `close` is invoked
 * the iterator drains remaining buffered items and ends.
 */
export function createOutputChannel(): OutputChannel {
  type Waiter = {
    resolve: (v: IteratorResult<AgentOutput>) => void;
    reject: (e: unknown) => void;
  };

  const buffered: AgentOutput[] = [];
  const waiters: Waiter[] = [];
  let closed = false;
  let failure: AdapterError | undefined;

  const wakeOne = (): void => {
    while (waiters.length > 0) {
      const waiter = waiters.shift();
      if (waiter === undefined) break;
      if (failure !== undefined) {
        waiter.reject(failure);
        continue;
      }
      const item = buffered.shift();
      if (item !== undefined) {
        waiter.resolve({ value: item, done: false });
        continue;
      }
      if (closed) {
        waiter.resolve({ value: undefined, done: true });
        continue;
      }
      // No item, not closed, no failure — put the waiter back and stop.
      waiters.unshift(waiter);
      return;
    }
  };

  return {
    push(output: AgentOutput): void {
      if (closed || failure !== undefined) return;
      buffered.push(output);
      wakeOne();
    },

    close(): void {
      if (closed) return;
      closed = true;
      wakeOne();
    },

    fail(err: unknown, platform?: PlatformId): void {
      if (failure !== undefined) return;
      failure = normalizeAdapterError(err, platform);
      closed = true;
      wakeOne();
    },

    iterable(): AsyncIterable<AgentOutput> {
      return {
        [Symbol.asyncIterator](): AsyncIterator<AgentOutput> {
          return {
            next(): Promise<IteratorResult<AgentOutput>> {
              if (failure !== undefined) {
                return Promise.reject(failure);
              }
              const item = buffered.shift();
              if (item !== undefined) {
                return Promise.resolve({ value: item, done: false });
              }
              if (closed) {
                return Promise.resolve({ value: undefined, done: true });
              }
              return new Promise<IteratorResult<AgentOutput>>((resolve, reject) => {
                waiters.push({ resolve, reject });
              });
            },
            return(): Promise<IteratorResult<AgentOutput>> {
              return Promise.resolve({ value: undefined, done: true });
            },
          };
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Error normalization wrapper
// ---------------------------------------------------------------------------

/**
 * Run `body` and translate any thrown value (sync or async) into an
 * {@link AdapterError} via {@link normalizeAdapterError} (Property 17).
 *
 * Use from `sendMessage` so that the contract `Promise<void>` always
 * rejects with the normalized error type, regardless of which transport
 * layer raised the original failure.
 */
export async function runNormalized<T>(
  platform: PlatformId,
  body: () => Promise<T> | T,
): Promise<T> {
  try {
    return await body();
  } catch (err) {
    throw normalizeAdapterError(err, platform);
  }
}
