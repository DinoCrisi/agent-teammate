/**
 * Property tests for the Bridge client (Tasks 13.4 and 13.6).
 *
 *  - Property 32 — Bridge broadcasts agent list to peers (Req 10.2)
 *  - Property 34 — Bridge disconnect marks remote agents disconnected (Req 10.4)
 *
 * Both tests run against the in-memory {@link createMockBridgeServer}
 * helper, which implements the same wire protocol as the real bridge
 * but runs entirely in the test harness. This keeps the property suite
 * deterministic without needing a real network.
 */

import fc from 'fast-check';
import { describe, test, expect } from 'vitest';
import { arbAgentName } from '../shared/protocol/arbitraries';
import { createBridgeClient, type PeerAgent } from './bridge-client';
import { createMockBridgeServer } from './mock-bridge';

/**
 * Run any pending microtasks so the mock socket can transition to
 * OPEN and deliver queued frames. Two flushes cover the typical
 * register → broadcast → roster delivery chain.
 */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

const arbAgentNameSet = fc.uniqueArray(arbAgentName, { minLength: 1, maxLength: 4 });

// ---------------------------------------------------------------------------
// Property 32 — Bridge broadcasts agent list to peers
// ---------------------------------------------------------------------------

describe('bridge client — agent list broadcasts', () => {
  // **Feature: agent-swarm-framework, Property 32: Bridge broadcasts agent list to peers**
  // Validates: Requirements 10.2
  test('after client A registers, client B observes the agent in onAgentList', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 8 }),
        arbAgentNameSet,
        arbAgentNameSet,
        async (account, agentsA, agentsB) => {
          const server = createMockBridgeServer();
          const noTimer = (): unknown => undefined;
          const noClear = (): void => undefined;

          const clientA = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });
          const clientB = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });

          const seenByB: Array<readonly PeerAgent[]> = [];
          clientB.onAgentList((peers) => {
            seenByB.push(peers);
          });

          clientA.connect();
          clientB.connect();
          await flush();

          // Register A's agents AFTER both sockets are open so we know the
          // resulting broadcast post-dates B's subscription.
          clientA.registerAgents(agentsA);
          clientB.registerAgents(agentsB);
          await flush();

          // 10.2 — every agent registered by A appears in B's view, and
          //        B's own agents do too (single-account roster).
          const lastSnapshot = seenByB[seenByB.length - 1] ?? [];
          const namesSeen = new Set(lastSnapshot.map((p) => p.name));
          for (const a of agentsA) expect(namesSeen.has(a)).toBe(true);
          for (const a of agentsB) expect(namesSeen.has(a)).toBe(true);
          for (const p of lastSnapshot) expect(p.account).toBe(account);

          clientA.disconnect();
          clientB.disconnect();
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 34 — Bridge disconnect marks remote agents disconnected
// ---------------------------------------------------------------------------

describe('bridge client — disconnect propagation', () => {
  // **Feature: agent-swarm-framework, Property 34: Bridge disconnect marks remote agents disconnected**
  // Validates: Requirements 10.4
  test('on bridge drop every remote agent is observed as disconnected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 8 }),
        arbAgentNameSet,
        arbAgentNameSet,
        async (account, agentsA, agentsB) => {
          const server = createMockBridgeServer();
          const noTimer = (): unknown => undefined;
          const noClear = (): void => undefined;

          const clientA = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });
          const clientB = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });

          clientA.connect();
          clientB.connect();
          await flush();

          clientA.registerAgents(agentsA);
          clientB.registerAgents(agentsB);
          await flush();

          // Sanity: B sees connected peers before the drop.
          const before = clientB.remoteAgents();
          expect(before.length).toBeGreaterThanOrEqual(agentsA.length);

          // Drop the bridge: every client's socket fires onclose.
          let postDropPeers: readonly PeerAgent[] = clientB.remoteAgents();
          const unsub = clientB.onAgentList((peers) => {
            postDropPeers = peers;
          });
          server.dropAll();
          await flush();
          unsub();

          // 10.4 — every formerly-known peer is now marked disconnected.
          for (const p of postDropPeers) expect(p.status).toBe('disconnected');
          // The flag is also reflected on the client's snapshot accessor.
          for (const p of clientB.remoteAgents()) {
            expect(p.status).toBe('disconnected');
          }
          expect(clientB.isConnected()).toBe(false);

          clientA.disconnect();
          clientB.disconnect();
        },
      ),
      { numRuns: 100 },
    );
  });
});
