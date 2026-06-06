/**
 * `StubAdapter` — a programmable adapter used by tests and by the
 * orchestration engine's `StubAdapter` slot when running in property
 * tests (see design.md §Testing Strategy).
 *
 * Behavior:
 *   - `sendMessage` records the input and asks the configured
 *     {@link StubScript} to produce a sequence of `AgentOutput`s.
 *     The outputs are pushed onto an internal channel that
 *     `receiveResponse` exposes as an async-iterable stream.
 *   - If the script throws (sync or async), the error is normalized to
 *     {@link AdapterError} both via the rejection of `sendMessage` and via
 *     the iterator's `next()` (Property 17).
 *
 * The default script emits a single `status: 'completed'` event so the
 * adapter is immediately usable without any configuration — handy for
 * smoke tests of the registry.
 *
 * Validates: Requirements 5.2, 5.4
 */

import {
  type AgentAdapter,
  type AgentAdapterFactory,
  type AgentCapabilities,
  type AgentInput,
  type AgentOutput,
} from '../types';
import { normalizeAdapterError } from '../types';
import { createOutputChannel } from './_base';

const PLATFORM = 'stub' as const;

const DEFAULT_CAPABILITIES: AgentCapabilities = {
  platform: PLATFORM,
  supportsStreaming: true,
  supportsTools: true,
  supportsSkills: true,
  models: ['stub-1'],
};

/**
 * Script the stub runs each time it is sent a message. Receives the
 * input and may return either an array of outputs (sync) or yield them
 * one-by-one via an async iterable. The adapter forwards every yielded
 * value verbatim onto its output channel.
 */
export type StubScript = (
  input: AgentInput,
) => Iterable<AgentOutput> | AsyncIterable<AgentOutput> | Promise<Iterable<AgentOutput>>;

export interface StubAdapterConfig {
  /** Override the default script. Receives the latest `AgentInput`. */
  script?: StubScript;
  /** Override the static capability descriptor. */
  capabilities?: AgentCapabilities;
}

const DEFAULT_SCRIPT: StubScript = () => [
  { kind: 'status', status: 'started' },
  { kind: 'status', status: 'completed' },
];

/**
 * Build a fresh stub adapter. Each call returns an independent instance
 * with its own output channel, suitable for parallel test scenarios.
 */
export function createStubAdapter(config: StubAdapterConfig = {}): AgentAdapter {
  const channel = createOutputChannel();
  const script = config.script ?? DEFAULT_SCRIPT;
  const capabilities = config.capabilities ?? DEFAULT_CAPABILITIES;

  return {
    platform: capabilities.platform,

    async sendMessage(input: AgentInput): Promise<void> {
      try {
        let outputs: Iterable<AgentOutput> | AsyncIterable<AgentOutput>;
        outputs = await script(input);
        for await (const out of toAsync(outputs)) {
          channel.push(out);
        }
        // Single-shot stub: signal end-of-stream so consumers can
        // observe completion via the standard async-iterator protocol.
        channel.close();
      } catch (err) {
        // Failure path: surface a normalized AdapterError both via the
        // rejection of `sendMessage` and via the response iterator
        // (Property 17). `channel.fail` performs the normalization.
        channel.fail(err, capabilities.platform);
        // `runNormalized` would rewrap, but the channel has already
        // produced the canonical AdapterError — rethrow it so the two
        // observation surfaces share `===` identity.
        throw normalizeAdapterError(err, capabilities.platform);
      }
    },

    receiveResponse(): AsyncIterable<AgentOutput> {
      return channel.iterable();
    },

    getCapabilities(): AgentCapabilities {
      return capabilities;
    },
  };
}

/** Coerce an `Iterable` or `AsyncIterable` into an `AsyncIterable`. */
async function* toAsync<T>(
  source: Iterable<T> | AsyncIterable<T>,
): AsyncIterable<T> {
  if (Symbol.asyncIterator in (source as object)) {
    for await (const item of source as AsyncIterable<T>) yield item;
  } else {
    for (const item of source as Iterable<T>) yield item;
  }
}

// ---------------------------------------------------------------------------
// Default-exported factory — picked up by `loadAdaptersFromModules`
// ---------------------------------------------------------------------------

const factory: AgentAdapterFactory = (config) =>
  createStubAdapter((config ?? {}) as StubAdapterConfig);

export default factory;
