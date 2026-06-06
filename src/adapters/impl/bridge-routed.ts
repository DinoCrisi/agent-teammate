/**
 * `BridgeRoutedAdapter` — exposes a remote agent reachable through a
 * Bridge client as a local {@link AgentAdapter}.
 *
 * From the orchestration engine's perspective the returned object is
 * indistinguishable from a local adapter (Property 33): it satisfies
 * the `AgentAdapter` contract, exchanges only platform-independent
 * `AgentInput` / `AgentOutput` shapes, and surfaces transport failures
 * as normalized {@link AdapterError}s (Property 17).
 *
 * Wire protocol (reuses the section-3 collaboration grammar):
 *   - `sendMessage(input)` publishes a `task_dispatch` SwarmMessage to
 *     the remote agent. The payload is the verbatim `AgentInput`.
 *   - Incoming SwarmMessages addressed to the local agent are translated
 *     into `AgentOutput`s:
 *       * `artifact_submit` → `{ kind: 'artifact', artifact }` followed by
 *         `{ kind: 'status', status: 'completed' }`.
 *       * `status` whose payload carries a known
 *         `{started, thinking, completed}` value → `{ kind: 'status', ... }`.
 *       * Other kinds are ignored — they belong to a different concern
 *         (e.g. `mention`, `review`) and are routed elsewhere on the bus.
 *
 * Connection state:
 *   - `peerStatus()` returns `'connected'` while the bridge link is up
 *     and `'disconnected'` after the bridge drops, satisfying
 *     Property 34. The flip happens synchronously inside the bridge
 *     client's `onDisconnected` callback, before any new dispatch can
 *     run.
 *
 * No `default` export — bridge-routed adapters are not auto-discovered;
 * they are constructed by the bridge bootstrap once a peer roster is
 * known. The registry's glob loader therefore skips this file.
 *
 * Validates: Requirements 10.3, 10.4, 5.3, 5.4
 */

import type {
  BridgeClient,
  PeerAgent,
} from '../../message-bus/bridge-client';
import type {
  AgentName,
  Artifact,
  SwarmMessage,
} from '../../shared/types';
import {
  AGENT_STATUSES,
  AdapterError,
  type AgentAdapter,
  type AgentCapabilities,
  type AgentInput,
  type AgentOutput,
  type AgentStatus,
  type PlatformId,
} from '../types';
import { createOutputChannel, type OutputChannel } from './_base';

/** Stable platform identifier exposed to the registry / orchestrator. */
export const BRIDGE_ROUTED_PLATFORM: PlatformId = 'bridge-routed';

const DEFAULT_LOCAL_AGENT: AgentName = '@coordinator';

const DEFAULT_CAPABILITIES: AgentCapabilities = {
  platform: BRIDGE_ROUTED_PLATFORM,
  supportsStreaming: true,
  supportsTools: true,
  supportsSkills: true,
  models: [],
};

export interface BridgeRoutedAdapterConfig {
  /** Client connected to the Bridge Server. */
  readonly client: BridgeClient;
  /** Mention-channel handle of the remote agent we're routing to. */
  readonly remoteAgent: AgentName;
  /** Local agent name used as the message `sender`. Defaults to `@coordinator`. */
  readonly localAgent?: AgentName;
  /**
   * Capability descriptor returned by `getCapabilities`. Defaults to a
   * generic descriptor with `platform = 'bridge-routed'`.
   */
  readonly capabilities?: AgentCapabilities;
}

/** Public surface of a bridge-routed adapter — superset of `AgentAdapter`. */
export interface BridgeRoutedAdapter extends AgentAdapter {
  /** Connection status of the remote peer (Property 34). */
  peerStatus(): 'connected' | 'disconnected';
  /** Cancel subscriptions and stop translating frames. */
  dispose(): void;
}

/**
 * Build a `BridgeRoutedAdapter` for `config.remoteAgent`.
 *
 * Each call returns an isolated adapter with its own output channel and
 * its own subscriptions on the bridge client. Disposal is fully
 * idempotent and releases every bridge subscription.
 */
export function createBridgeRoutedAdapter(
  config: BridgeRoutedAdapterConfig,
): BridgeRoutedAdapter {
  const localAgent = config.localAgent ?? DEFAULT_LOCAL_AGENT;
  const remoteAgent = config.remoteAgent;
  const capabilities = config.capabilities ?? DEFAULT_CAPABILITIES;
  const client = config.client;

  const channel: OutputChannel = createOutputChannel();
  let status: 'connected' | 'disconnected' =
    client.isConnected() ? 'connected' : 'disconnected';

  // Track peer status from agent_list broadcasts so the adapter's view
  // stays consistent with the bridge's authoritative roster.
  const unsubAgentList = client.onAgentList((peers: readonly PeerAgent[]) => {
    const found = peers.find((p) => p.name === remoteAgent);
    if (found !== undefined) {
      status = found.status;
    }
  });

  // Property 34 — flip the status synchronously when the bridge drops.
  const unsubDisconnected = client.onDisconnected(() => {
    status = 'disconnected';
  });

  const unsubConnected = client.onConnected(() => {
    // Optimistically restore — the next agent_list broadcast confirms.
    status = 'connected';
  });

  const unsubMessage = client.onMessage((msg: SwarmMessage) => {
    if (msg.sender !== remoteAgent) return; // Not from our peer.
    if (msg.receiver !== localAgent && msg.receiver !== '@coordinator') return;

    if (msg.kind === 'artifact_submit') {
      const artifact = coerceArtifact(msg.payload);
      if (artifact !== undefined) {
        channel.push({ kind: 'artifact', artifact });
        channel.push({ kind: 'status', status: 'completed' });
      }
      return;
    }

    if (msg.kind === 'status') {
      const s = coerceStatus(msg.payload);
      if (s !== undefined) channel.push({ kind: 'status', status: s });
      return;
    }

    // Other kinds (mention / review / task_dispatch) are not part of
    // the worker→coordinator response stream; ignore.
  });

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    unsubAgentList();
    unsubDisconnected();
    unsubConnected();
    unsubMessage();
    channel.close();
  };

  return {
    platform: capabilities.platform,

    async sendMessage(input: AgentInput): Promise<void> {
      // Property 34: refuse dispatch when the peer is disconnected so
      // the adapter's status is observed *before* any further dispatch.
      if (status === 'disconnected') {
        throw new AdapterError(
          `bridge peer "${remoteAgent}" is disconnected`,
          { platform: capabilities.platform },
        );
      }
      try {
        const wire: SwarmMessage = {
          sender: localAgent,
          receiver: remoteAgent,
          sessionId: input.sessionId,
          kind: 'task_dispatch',
          payload: input,
          timestamp: Date.now(),
        };
        client.sendSwarmMessage(wire);
      } catch (err) {
        // Funnel transport failures through the standard normalization
        // path so observers always see an AdapterError (Property 17).
        const normalized = new AdapterError(
          `failed to ship dispatch to bridge peer "${remoteAgent}"`,
          { platform: capabilities.platform, cause: err },
        );
        channel.fail(normalized, capabilities.platform);
        throw normalized;
      }
    },

    receiveResponse(): AsyncIterable<AgentOutput> {
      return channel.iterable();
    },

    getCapabilities(): AgentCapabilities {
      return capabilities;
    },

    peerStatus(): 'connected' | 'disconnected' {
      return status;
    },

    dispose,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function coerceArtifact(payload: unknown): Artifact | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const p = payload as { content?: unknown; log?: unknown; tokensUsed?: unknown };
  if (
    'content' in p &&
    typeof p.log === 'string' &&
    typeof p.tokensUsed === 'number' &&
    Number.isFinite(p.tokensUsed)
  ) {
    return { content: p.content, log: p.log, tokensUsed: p.tokensUsed };
  }
  return undefined;
}

function coerceStatus(payload: unknown): AgentStatus | undefined {
  if (typeof payload === 'string' && (AGENT_STATUSES as readonly string[]).includes(payload)) {
    return payload as AgentStatus;
  }
  if (typeof payload === 'object' && payload !== null) {
    const s = (payload as { status?: unknown }).status;
    if (typeof s === 'string' && (AGENT_STATUSES as readonly string[]).includes(s)) {
      return s as AgentStatus;
    }
  }
  return undefined;
}
