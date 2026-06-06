/**
 * Property test for Task 13.5.
 *
 *  - Property 33 — Remote adapters are interface-equivalent to local ones (Req 10.3)
 *
 * The harness wires two `BridgeClient`s through an in-memory mock
 * bridge: the "client" side hosts a `BridgeRoutedAdapter` for a peer
 * agent, and the "remote" side simulates the agent by replying with an
 * `artifact_submit` SwarmMessage for every incoming `task_dispatch`.
 *
 * The property asserts that the values produced by `sendMessage` /
 * `receiveResponse` satisfy the *same* unified `AgentOutput` schema a
 * local adapter would produce — `isAgentOutput(out)` returns `true` and
 * the `AgentAdapter` surface from `isAgentAdapter` is satisfied.
 */

import fc from 'fast-check';
import { describe, test, expect } from 'vitest';

import { createBridgeClient } from '../../message-bus/bridge-client';
import { createMockBridgeServer } from '../../message-bus/mock-bridge';
import {
  isAgentAdapter,
  isAgentOutput,
  type AgentOutput,
} from '../types';
import { arbAgentInput } from '../arbitraries';
import { arbAgentName } from '../../shared/protocol/arbitraries';
import { createBridgeRoutedAdapter } from './bridge-routed';
import type { SwarmMessage, AgentName } from '../../shared/types';
import { print, parse } from '../../shared/protocol/message';

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('bridge-routed adapter — interface equivalence', () => {
  // **Feature: agent-swarm-framework, Property 33: Remote adapters are interface-equivalent to local ones**
  // Validates: Requirements 10.3
  test('responses from a bridge-routed adapter match the unified AgentOutput schema', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 8 }),
        arbAgentName as unknown as fc.Arbitrary<AgentName>,
        arbAgentInput,
        async (account, remoteAgentRaw, input) => {
          // Remote agent must be distinct from the local one ('@coordinator')
          const remoteAgent: AgentName =
            remoteAgentRaw === '@coordinator' ? '@worker_1' : remoteAgentRaw;
          const localAgent: AgentName = '@coordinator';

          const server = createMockBridgeServer();
          const noTimer = (): unknown => undefined;
          const noClear = (): void => undefined;

          const localClient = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });
          const remoteClient = createBridgeClient({
            url: 'ws://mock',
            account,
            factory: server.factory,
            setTimer: noTimer,
            clearTimer: noClear,
          });

          // Remote side: when it receives a `task_dispatch` for its
          // agent, it replies with an `artifact_submit` carrying a
          // canonical Artifact payload.
          remoteClient.onMessage((msg) => {
            if (msg.kind !== 'task_dispatch') return;
            if (msg.receiver !== remoteAgent) return;
            const reply: SwarmMessage = {
              sender: remoteAgent,
              receiver: msg.sender,
              sessionId: msg.sessionId,
              kind: 'artifact_submit',
              payload: {
                content: { ok: true },
                log: 'remote completed',
                tokensUsed: 7,
              },
              timestamp: Date.now(),
            };
            // Round-trip through the section-3 protocol to emulate the
            // wire encoding the bridge actually uses.
            const wire = print(reply);
            const parsed = parse(wire);
            expect(parsed.ok).toBe(true);
            remoteClient.sendSwarmMessage(reply);
          });

          localClient.connect();
          remoteClient.connect();
          await flush();
          remoteClient.registerAgents([remoteAgent]);
          localClient.registerAgents([localAgent]);
          await flush();

          const adapter = createBridgeRoutedAdapter({
            client: localClient,
            remoteAgent,
            localAgent,
          });

          // 10.3 — the bridge-routed adapter satisfies the same
          //        AgentAdapter surface that local adapters do.
          expect(isAgentAdapter(adapter)).toBe(true);
          const caps = adapter.getCapabilities();
          expect(typeof caps.platform).toBe('string');
          expect(caps.platform.length).toBeGreaterThan(0);

          await adapter.sendMessage(input);
          // Allow the round-trip to complete.
          await flush();
          await flush();

          // Drain the response stream up to and including the first
          // `status: completed` event.
          const observed: AgentOutput[] = [];
          const it = adapter.receiveResponse()[Symbol.asyncIterator]();
          // Use a hard cap so a misbehaving channel can't hang the test.
          for (let i = 0; i < 8; i += 1) {
            const r = await Promise.race<IteratorResult<AgentOutput> | 'timeout'>([
              it.next(),
              new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 50)),
            ]);
            if (r === 'timeout') break;
            if (r.done) break;
            observed.push(r.value);
            if (r.value.kind === 'status' && r.value.status === 'completed') break;
          }

          // Property 33 / 16: every observed event matches the unified
          // AgentOutput discriminated union.
          for (const out of observed) {
            expect(isAgentOutput(out)).toBe(true);
          }
          // Sanity: at least one event surfaced — adapter actually responded.
          expect(observed.length).toBeGreaterThan(0);

          adapter.dispose();
          localClient.disconnect();
          remoteClient.disconnect();
        },
      ),
      { numRuns: 100 },
    );
  });
});
