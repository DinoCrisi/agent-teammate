/**
 * In-memory mock Bridge Server, used by the bridge-client property
 * tests (Properties 32, 33, 34) to avoid spinning up real WebSockets.
 *
 * The mock implements the same wire protocol as the real bridge: frames
 * are JSON-encoded, embedded `SwarmMessage` payloads use the canonical
 * collaboration protocol grammar, and per-account roster broadcasts mirror
 * Requirement 10.2.
 *
 * Not exported from the module's public index — it's only consumed by
 * the test suites in this directory and by the bridge-routed adapter
 * test in `src/adapters/impl/`.
 */

import type {
  BridgeFrame,
  PeerAgent,
  WebSocketFactory,
  WebSocketLike,
} from './bridge-client';
import { BRIDGE_WS_OPEN } from './bridge-client';
import type { AgentName } from '../shared/types';

interface MockSocket extends WebSocketLike {
  /** Inject a frame "from server → client". */
  serverPush(frame: BridgeFrame): void;
}

interface ConnectedClient {
  socket: MockSocket;
  account: string | undefined;
  agents: Set<AgentName>;
}

export interface MockBridgeServer {
  /** Inject this factory into a {@link createBridgeClient} call. */
  factory: WebSocketFactory;
  /** Number of clients with an open socket. */
  size(): number;
  /** Drop every connected socket (simulates the server going away). */
  dropAll(): void;
  /** Per-account view of the current roster. */
  roster(account: string): readonly PeerAgent[];
  /** Inject an inbound `message` frame to every client of `account` except `from`. */
  broadcastMessage(account: string, from: MockSocket | undefined, payload: string): void;
}

export function createMockBridgeServer(): MockBridgeServer {
  const clients = new Set<ConnectedClient>();

  const peersOfAccount = (account: string): PeerAgent[] => {
    const peers: PeerAgent[] = [];
    for (const c of clients) {
      if (c.account !== account) continue;
      for (const a of c.agents) {
        peers.push({ account, name: a, status: 'connected' });
      }
    }
    return peers;
  };

  const broadcastRoster = (account: string): void => {
    const peers = peersOfAccount(account);
    for (const c of clients) {
      if (c.account !== account) continue;
      c.socket.serverPush({ type: 'agent_list', peers });
    }
  };

  const factory: WebSocketFactory = (_url) => {
    let openHandler: ((ev: unknown) => void) | null = null;
    let messageHandler: ((ev: { data: string }) => void) | null = null;
    let closeHandler: ((ev: { code?: number; reason?: string }) => void) | null = null;
    let errorHandler: ((ev: unknown) => void) | null = null;
    let readyState: number = 0;

    const client: ConnectedClient = {
      socket: undefined as unknown as MockSocket,
      account: undefined,
      agents: new Set<AgentName>(),
    };

    const socket: MockSocket = {
      get readyState(): number {
        return readyState;
      },
      set readyState(v: number) {
        readyState = v;
      },
      get onopen() {
        return openHandler;
      },
      set onopen(h) {
        openHandler = h;
        // Open asynchronously after the handler is wired, mirroring real WebSockets.
        if (h !== null && readyState === 0) {
          queueMicrotask(() => {
            readyState = BRIDGE_WS_OPEN;
            h({});
          });
        }
      },
      get onmessage() {
        return messageHandler;
      },
      set onmessage(h) {
        messageHandler = h;
      },
      get onclose() {
        return closeHandler;
      },
      set onclose(h) {
        closeHandler = h;
      },
      get onerror() {
        return errorHandler;
      },
      set onerror(h) {
        errorHandler = h;
      },
      send(data: string): void {
        if (readyState !== BRIDGE_WS_OPEN) return;
        let frame: BridgeFrame;
        try {
          frame = JSON.parse(data) as BridgeFrame;
        } catch {
          return;
        }
        switch (frame.type) {
          case 'login': {
            client.account = frame.account;
            broadcastRoster(frame.account);
            return;
          }
          case 'register': {
            for (const a of frame.agents) client.agents.add(a);
            if (client.account !== undefined) broadcastRoster(client.account);
            return;
          }
          case 'unregister': {
            for (const a of frame.agents) client.agents.delete(a);
            if (client.account !== undefined) broadcastRoster(client.account);
            return;
          }
          case 'message': {
            if (client.account === undefined) return;
            for (const c of clients) {
              if (c === client || c.account !== client.account) continue;
              c.socket.serverPush({ type: 'message', message: frame.message });
            }
            return;
          }
          default:
            return;
        }
      },
      close(): void {
        if (readyState === 3 /* CLOSED */) return;
        readyState = 3;
        clients.delete(client);
        const account = client.account;
        if (closeHandler !== null) closeHandler({});
        if (account !== undefined) broadcastRoster(account);
      },
      serverPush(frame): void {
        if (readyState !== BRIDGE_WS_OPEN) return;
        if (messageHandler !== null) messageHandler({ data: JSON.stringify(frame) });
      },
    };

    client.socket = socket;
    clients.add(client);
    return socket;
  };

  return {
    factory,
    size(): number {
      return clients.size;
    },
    dropAll(): void {
      // Snapshot first because `close()` mutates the set.
      const snapshot = [...clients];
      for (const c of snapshot) c.socket.close();
    },
    roster(account: string): readonly PeerAgent[] {
      return peersOfAccount(account);
    },
    broadcastMessage(account, from, payload): void {
      for (const c of clients) {
        if (c.account !== account) continue;
        if (from !== undefined && c.socket === from) continue;
        c.socket.serverPush({ type: 'message', message: payload });
      }
    },
  };
}
