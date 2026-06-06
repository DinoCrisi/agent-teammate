/**
 * WebSocket Bridge client (Task 13).
 *
 * The Bridge connects multiple desktop clients of the same account so
 * remote agents can be invoked through the same `AgentAdapter` contract
 * as local ones. This module implements the *client-side* of that link:
 *
 *   - Connect to a Bridge Server via an injectable {@link WebSocketLike}.
 *   - Send a `login` frame, then publish the local agent roster
 *     (`register` / `unregister`).
 *   - Subscribe to peer-roster broadcasts (`agent_list`).
 *   - Forward inter-agent {@link SwarmMessage} traffic in both
 *     directions, reusing the section-3 collaboration protocol's
 *     {@link parse} / {@link print} as the on-wire encoding for the
 *     embedded SwarmMessages.
 *   - Reconnect with exponential back-off (1s, 2s, 4s, 8s, 16s, 30s)
 *     and immediately mark every remote peer as `disconnected` on drop
 *     (Requirement 10.4 / Property 34).
 *
 * Validates: Requirements 10.1, 10.2, 10.4
 */

import type { AgentName, SwarmMessage } from '../shared/types';
import { parse, print } from '../shared/protocol/message';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Description of an agent published by a bridge peer.
 *
 * `account` lets a future test or UI distinguish agents on shared
 * Bridge servers; `status` flips to `'disconnected'` whenever the
 * client's link to the bridge drops (Property 34).
 */
export interface PeerAgent {
  readonly account: string;
  readonly name: AgentName;
  readonly status: 'connected' | 'disconnected';
}

/**
 * Wire frames exchanged between client and bridge server.
 *
 * Frames are JSON-encoded; the embedded `message` field of a `'message'`
 * frame is the canonical {@link print} of a {@link SwarmMessage}, so the
 * application-level traffic still flows through the section-3 protocol
 * grammar without modification.
 */
export type BridgeFrame =
  | { readonly type: 'login'; readonly account: string }
  | { readonly type: 'register'; readonly agents: readonly AgentName[] }
  | { readonly type: 'unregister'; readonly agents: readonly AgentName[] }
  | { readonly type: 'agent_list'; readonly peers: readonly PeerAgent[] }
  | { readonly type: 'message'; readonly message: string };

/**
 * Minimal subset of the W3C `WebSocket` surface this client relies on.
 * Real `WebSocket` instances satisfy this contract by construction; tests
 * inject in-memory implementations through {@link WebSocketFactory}.
 */
export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

/** Open `readyState` (mirrors `WebSocket.OPEN`). */
export const BRIDGE_WS_OPEN = 1;

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface BridgeClientOptions {
  readonly url: string;
  readonly account: string;
  readonly factory: WebSocketFactory;
  /**
   * Reconnect back-off schedule in milliseconds. Defaults to
   * `[1000, 2000, 4000, 8000, 16000, 30000]`. The last value is the
   * cap and is reused for subsequent attempts.
   */
  readonly backoffSchedule?: readonly number[];
  /** Injectable timer for tests. Defaults to `setTimeout`. */
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  /** Wall-clock millis source for outbound message timestamps. */
  readonly now?: () => number;
}

export interface BridgeClient {
  /** Open the underlying socket and begin the handshake. */
  connect(): void;
  /**
   * Permanently close the bridge link. Cancels any pending reconnect
   * timer; subsequent `connect()` calls are no-ops.
   */
  disconnect(): void;
  /** Add agents to the local roster and announce them to the bridge. */
  registerAgents(agents: readonly AgentName[]): void;
  /** Remove agents from the local roster. */
  unregisterAgents(agents: readonly AgentName[]): void;
  /** Forward a SwarmMessage through the bridge using {@link print}. */
  sendSwarmMessage(msg: SwarmMessage): void;
  /** `true` while the underlying socket is open. */
  isConnected(): boolean;
  /** Snapshot of peer agents observed via `agent_list` broadcasts. */
  remoteAgents(): readonly PeerAgent[];
  /** Snapshot of locally registered agent names. */
  localAgents(): readonly AgentName[];

  // -- Subscriptions -------------------------------------------------------

  onAgentList(handler: (peers: readonly PeerAgent[]) => void): () => void;
  onMessage(handler: (msg: SwarmMessage) => void): () => void;
  onConnected(handler: () => void): () => void;
  onDisconnected(handler: () => void): () => void;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

const DEFAULT_BACKOFF: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];

/**
 * Build a bridge client. Each call returns an isolated client with its
 * own subscriptions and reconnect state — instances do not share globals.
 */
export function createBridgeClient(options: BridgeClientOptions): BridgeClient {
  const backoff = options.backoffSchedule ?? DEFAULT_BACKOFF;
  const setTimer =
    options.setTimer ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
  const clearTimer =
    options.clearTimer ??
    ((handle: unknown): void => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const now = options.now ?? Date.now;

  let socket: WebSocketLike | undefined;
  let connected = false;
  let attempt = 0;
  let disposed = false;
  let pendingReconnect: unknown | undefined;

  const localRoster = new Set<AgentName>();
  let remotePeers: PeerAgent[] = [];

  const agentListHandlers = new Set<(peers: readonly PeerAgent[]) => void>();
  const messageHandlers = new Set<(msg: SwarmMessage) => void>();
  const connectedHandlers = new Set<() => void>();
  const disconnectedHandlers = new Set<() => void>();

  const fanout = <T>(set: Set<(arg: T) => void>, arg: T): void => {
    // Snapshot subscribers so handlers that subscribe / unsubscribe
    // during dispatch do not perturb in-flight delivery.
    for (const h of [...set]) {
      try {
        h(arg);
      } catch {
        // Subscriber errors are swallowed — they must not bring the bus down.
      }
    }
  };

  const sendFrame = (frame: BridgeFrame): void => {
    if (socket === undefined || socket.readyState !== BRIDGE_WS_OPEN) return;
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      // Swallow transport-level send errors; reconnection logic will
      // observe the eventual `onclose` and recover.
    }
  };

  const handleFrame = (data: string): void => {
    let frame: BridgeFrame;
    try {
      frame = JSON.parse(data) as BridgeFrame;
    } catch {
      return;
    }
    if (frame === null || typeof frame !== 'object') return;

    switch (frame.type) {
      case 'agent_list': {
        // Replace the peer list verbatim; bridge is the source of truth.
        // Defensive copy so subscribers cannot mutate our snapshot.
        remotePeers = (frame.peers ?? []).map((p) => ({ ...p }));
        fanout(agentListHandlers, remotePeers as readonly PeerAgent[]);
        return;
      }
      case 'message': {
        const result = parse(frame.message);
        if (!result.ok) return; // Malformed payload — drop silently.
        fanout(messageHandlers, result.value);
        return;
      }
      // Frames clients shouldn't receive (login / register / unregister)
      // are ignored. The bridge server is responsible for filtering.
      default:
        return;
    }
  };

  const markRemotesDisconnected = (): void => {
    if (remotePeers.length === 0) return;
    remotePeers = remotePeers.map((p) =>
      p.status === 'disconnected' ? p : { ...p, status: 'disconnected' },
    );
    fanout(agentListHandlers, remotePeers as readonly PeerAgent[]);
  };

  const scheduleReconnect = (): void => {
    if (disposed) return;
    const idx = Math.min(attempt, backoff.length - 1);
    const delay = backoff[idx] ?? 0;
    attempt += 1;
    pendingReconnect = setTimer(() => {
      pendingReconnect = undefined;
      open();
    }, delay);
  };

  const open = (): void => {
    if (disposed) return;
    let ws: WebSocketLike;
    try {
      ws = options.factory(options.url);
    } catch {
      // Factory failure: treat as immediate close and back off.
      scheduleReconnect();
      return;
    }
    socket = ws;

    ws.onopen = (): void => {
      connected = true;
      attempt = 0;
      // Handshake: announce account and (any) preexisting roster.
      sendFrame({ type: 'login', account: options.account });
      if (localRoster.size > 0) {
        sendFrame({ type: 'register', agents: [...localRoster] });
      }
      fanout(connectedHandlers, undefined as void);
    };

    ws.onmessage = (ev): void => handleFrame(ev.data);

    ws.onerror = (): void => {
      // No-op: rely on `onclose` to drive the reconnect path. Real
      // WebSocket implementations always fire `onclose` after an error.
    };

    ws.onclose = (): void => {
      const wasConnected = connected;
      connected = false;
      socket = undefined;
      // Property 34: every remote peer must be marked `disconnected`
      // before any further dispatch attempt happens, so we update
      // synchronously inside the close handler.
      markRemotesDisconnected();
      if (wasConnected) {
        fanout(disconnectedHandlers, undefined as void);
      }
      scheduleReconnect();
    };
  };

  return {
    connect(): void {
      if (disposed) return;
      if (socket !== undefined) return; // Already connecting / connected.
      open();
    },

    disconnect(): void {
      disposed = true;
      if (pendingReconnect !== undefined) {
        clearTimer(pendingReconnect);
        pendingReconnect = undefined;
      }
      const s = socket;
      socket = undefined;
      connected = false;
      if (s !== undefined) {
        try {
          s.close();
        } catch {
          /* ignore */
        }
      }
    },

    registerAgents(agents): void {
      let changed = false;
      for (const a of agents) {
        if (!localRoster.has(a)) {
          localRoster.add(a);
          changed = true;
        }
      }
      if (changed && connected) {
        sendFrame({ type: 'register', agents: [...agents] });
      }
    },

    unregisterAgents(agents): void {
      let changed = false;
      for (const a of agents) {
        if (localRoster.delete(a)) changed = true;
      }
      if (changed && connected) {
        sendFrame({ type: 'unregister', agents: [...agents] });
      }
    },

    sendSwarmMessage(msg: SwarmMessage): void {
      // Force a stable timestamp if the caller didn't provide one.
      const wire = msg.timestamp === undefined ? { ...msg, timestamp: now() } : msg;
      sendFrame({ type: 'message', message: print(wire) });
    },

    isConnected(): boolean {
      return connected;
    },

    remoteAgents(): readonly PeerAgent[] {
      // Return a defensive copy so external mutation can't perturb us.
      return remotePeers.map((p) => ({ ...p }));
    },

    localAgents(): readonly AgentName[] {
      return [...localRoster];
    },

    onAgentList(handler): () => void {
      agentListHandlers.add(handler);
      return () => {
        agentListHandlers.delete(handler);
      };
    },

    onMessage(handler): () => void {
      messageHandlers.add(handler);
      return () => {
        messageHandlers.delete(handler);
      };
    },

    onConnected(handler): () => void {
      connectedHandlers.add(handler);
      return () => {
        connectedHandlers.delete(handler);
      };
    },

    onDisconnected(handler): () => void {
      disconnectedHandlers.add(handler);
      return () => {
        disconnectedHandlers.delete(handler);
      };
    },
  };
}
