/**
 * Property test for the Mention Channel UI (task 12.2).
 *
 * **Feature: agent-swarm-framework, Property 11: Mention input visibility tracks session status**
 * Validates: Requirements 4.1
 *
 * For *any* Swarm Session and the resulting UI render, the Mention
 * Channel input element is present in the rendered tree if and only
 * if the session's status is not `'delivered'`.
 */

import { describe, test, expect, afterEach } from 'vitest';
import fc from 'fast-check';
import { cleanup, render } from '@testing-library/react';
import { MentionChannel } from './MentionChannel';
import { createMessageBus } from '../../message-bus';
import {
  SessionStatus,
  type SessionStatus as SessionStatusT,
  type SwarmSession,
} from '../../shared/types';
import { arbUuid } from '../../shared/protocol/arbitraries';

// Each fc.assert iteration mounts a fresh component; clean DOM between iterations.
afterEach(() => {
  cleanup();
});

const ALL_SESSION_STATUSES: readonly SessionStatusT[] = [
  SessionStatus.Created,
  SessionStatus.Decomposing,
  SessionStatus.Dispatching,
  SessionStatus.Executing,
  SessionStatus.Reviewing,
  SessionStatus.Delivered,
];

const arbSessionStatus: fc.Arbitrary<SessionStatusT> = fc.constantFrom(
  ...ALL_SESSION_STATUSES,
);

const arbSession: fc.Arbitrary<SwarmSession> = fc.record({
  id: arbUuid,
  userRequest: fc.string({ maxLength: 32 }),
  status: arbSessionStatus,
  tasks: fc.constant([]),
  createdAt: fc.integer({ min: 0, max: 1_000_000 }),
});

describe('MentionChannel — visibility tracks session status', () => {
  // **Feature: agent-swarm-framework, Property 11: Mention input visibility tracks session status**
  // Validates: Requirements 4.1
  test('input is rendered iff session.status !== "delivered"', () => {
    fc.assert(
      fc.property(arbSession, (session) => {
        const bus = createMessageBus({ now: () => 0 });
        const { queryByTestId } = render(
          <MentionChannel session={session} bus={bus} />,
        );

        const input = queryByTestId('mention-input');
        const isVisible = input !== null;
        const expectedVisible = session.status !== SessionStatus.Delivered;

        expect(isVisible).toBe(expectedVisible);

        cleanup(); // tear down inside the property iteration too
      }),
      { numRuns: 200 },
    );
  });
});
