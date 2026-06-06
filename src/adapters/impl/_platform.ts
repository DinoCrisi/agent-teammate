/**
 * Shared scaffolding for HTTP-backed real-platform adapters
 * (Claude Code / Codex / OpenClaw / Hermes).
 *
 * Every platform-specific file:
 *   1. Declares its `PlatformId` and {@link AgentCapabilities}.
 *   2. Provides a {@link RequestEncoder} that turns an `AgentInput` into a
 *      platform-specific request body.
 *   3. Provides a {@link ResponseDecoder} that pushes unified
 *      {@link AgentOutput} values onto the channel as platform events
 *      arrive.
 *
 * The shared helper here owns the parts that would otherwise be repeated
 * in every file — error normalization (Property 17), fetch transport
 * injection, and the async-iterable plumbing — so each platform file
 * stays focused on its own protocol mapping.
 *
 * No `default` export lives in this file, so the registry's glob loader
 * skips it (it only registers modules whose default export is a function).
 */

import {
  AdapterError,
  type AgentAdapter,
  type AgentCapabilities,
  type AgentInput,
  type AgentOutput,
} from '../types';
import { createOutputChannel, runNormalized } from './_base';

/** Minimal `fetch`-shaped transport, narrowed to what adapters need. */
export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResponse>;

export interface FetchInit {
  readonly method: 'POST';
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly signal?: AbortSignal;
}

export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  /** Response body as a string. Adapters parse it themselves. */
  text(): Promise<string>;
}

/** Platform request encoder: AgentInput → wire body. */
export type RequestEncoder = (
  input: AgentInput,
  config: PlatformAdapterRuntimeConfig,
) => { readonly url: string; readonly body: string; readonly headers: Record<string, string> };

/** Platform response decoder: wire body → unified AgentOutput stream. */
export type ResponseDecoder = (
  rawBody: string,
  push: (out: AgentOutput) => void,
) => void;

export interface PlatformAdapterRuntimeConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly model: string;
}

export interface PlatformAdapterConfig extends Partial<PlatformAdapterRuntimeConfig> {
  /** Injectable transport. Defaults to `globalThis.fetch` if available. */
  readonly fetch?: FetchLike;
}

export interface PlatformAdapterDescriptor {
  readonly capabilities: AgentCapabilities;
  readonly defaults: PlatformAdapterRuntimeConfig;
  readonly encode: RequestEncoder;
  readonly decode: ResponseDecoder;
}

/**
 * Build an `AgentAdapter` for an HTTP-style platform.
 *
 * The returned adapter:
 *   - Resolves runtime config by overlaying the caller-provided
 *     {@link PlatformAdapterConfig} on top of the platform defaults.
 *   - Uses the supplied `fetch` (or `globalThis.fetch`) to ship the
 *     encoded request.
 *   - Pushes decoded `AgentOutput` events onto an internal channel that
 *     `receiveResponse` exposes as an async iterable.
 *   - Funnels every error through {@link runNormalized} so callers always
 *     observe an {@link AdapterError} on the rejection path.
 */
export function createPlatformAdapter(
  descriptor: PlatformAdapterDescriptor,
  config: PlatformAdapterConfig = {},
): AgentAdapter {
  const platform = descriptor.capabilities.platform;
  const runtime: PlatformAdapterRuntimeConfig = {
    baseUrl: config.baseUrl ?? descriptor.defaults.baseUrl,
    apiKey: config.apiKey ?? descriptor.defaults.apiKey,
    model: config.model ?? descriptor.defaults.model,
  };
  const fetchImpl: FetchLike =
    config.fetch ?? (globalThis as unknown as { fetch?: FetchLike }).fetch ?? noFetch(platform);
  const channel = createOutputChannel();

  return {
    platform,

    async sendMessage(input: AgentInput): Promise<void> {
      await runNormalized(platform, async () => {
        const { url, body, headers } = descriptor.encode(input, runtime);
        let response: FetchResponse;
        try {
          response = await fetchImpl(url, { method: 'POST', headers, body });
        } catch (err) {
          channel.fail(err, platform);
          throw err;
        }

        if (!response.ok) {
          const text = await safeText(response);
          const err = new AdapterError(
            `${platform} returned HTTP ${response.status} ${response.statusText}: ${text}`,
            { platform },
          );
          channel.fail(err, platform);
          throw err;
        }

        const raw = await response.text();
        try {
          descriptor.decode(raw, (out) => channel.push(out));
        } catch (err) {
          channel.fail(err, platform);
          throw err;
        }
        channel.close();
      });
    },

    receiveResponse(): AsyncIterable<AgentOutput> {
      return channel.iterable();
    },

    getCapabilities(): AgentCapabilities {
      return descriptor.capabilities;
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function noFetch(platform: string): FetchLike {
  return () => {
    throw new AdapterError(
      `${platform} adapter has no fetch transport configured; ` +
        'pass `fetch` in the adapter config or run in an environment that exposes globalThis.fetch.',
      { platform },
    );
  };
}

async function safeText(response: FetchResponse): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '<no body>';
  }
}
