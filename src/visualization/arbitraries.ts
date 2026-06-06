/**
 * fast-check arbitraries used by the visualization property tests.
 *
 * The visualization layer is pure with respect to its inputs (session,
 * agent list, particle list) — these generators stay close to that
 * boundary so tests don't have to spin up the full orchestration stack.
 */

import fc from 'fast-check';
import {
  SessionStatus,
  TaskStatus,
  type AgentName,
  type SwarmSession,
  type TaskNode,
  type TaskStatus as TaskStatusT,
} from '../shared/types';
import { arbAgentName, arbUuid } from '../shared/protocol/arbitraries';

const ALL_TASK_STATUSES: readonly TaskStatusT[] = [
  TaskStatus.Unassigned,
  TaskStatus.Assigned,
  TaskStatus.InProgress,
  TaskStatus.Submitted,
  TaskStatus.Approved,
  TaskStatus.Failed,
];

export const arbTaskStatus: fc.Arbitrary<TaskStatusT> = fc.constantFrom(
  ...ALL_TASK_STATUSES,
);

/** Subset of statuses that are "idle" per Requirement 8.4. */
export const arbIdleTaskStatus: fc.Arbitrary<TaskStatusT> = fc.constantFrom(
  TaskStatus.Unassigned,
  TaskStatus.Approved,
);

/** Statuses that are *not* idle — so `mode === 'active'` is forced. */
export const arbActiveTaskStatus: fc.Arbitrary<TaskStatusT> = fc.constantFrom(
  TaskStatus.Assigned,
  TaskStatus.InProgress,
  TaskStatus.Submitted,
  TaskStatus.Failed,
);

/** Build a TaskNode for the given assignee (matched via `suggestedAgent`). */
export function arbTaskFor(
  agent: AgentName,
  statusArb: fc.Arbitrary<TaskStatusT> = arbTaskStatus,
): fc.Arbitrary<TaskNode> {
  return fc
    .record({
      id: fc.string({ minLength: 1, maxLength: 8 }),
      goal: fc.string({ minLength: 1, maxLength: 16 }),
      input: fc.constant<unknown>(null),
      suggestedAgent: fc.constant(agent),
      status: statusArb,
    })
    .map(
      (raw): TaskNode => ({
        id: raw.id,
        goal: raw.goal,
        input: raw.input,
        suggestedAgent: raw.suggestedAgent,
        status: raw.status,
      }),
    );
}

/**
 * Generate `{ session, agents }` such that every task's `suggestedAgent`
 * is drawn from `agents`. `agents` is non-empty and unique.
 */
export const arbSessionWithAgents: fc.Arbitrary<{
  session: SwarmSession;
  agents: AgentName[];
}> = fc
  .uniqueArray(arbAgentName, { minLength: 1, maxLength: 6, selector: (n) => n })
  .chain((agents) =>
    fc
      .array(
        fc.constantFrom(...agents).chain((a) => arbTaskFor(a)),
        { maxLength: 8 },
      )
      .chain((tasks) =>
        fc.record({
          session: fc.record({
            id: arbUuid,
            userRequest: fc.string({ maxLength: 32 }),
            status: fc.constant<SwarmSession['status']>(SessionStatus.Executing),
            tasks: fc.constant(tasks),
            createdAt: fc.integer({ min: 0, max: 1_000_000 }),
          }),
          agents: fc.constant(agents),
        }),
      ),
  );

/** Same shape as `arbSessionWithAgents` but every task is in an idle status. */
export const arbIdleSessionWithAgents: fc.Arbitrary<{
  session: SwarmSession;
  agents: AgentName[];
}> = fc
  .uniqueArray(arbAgentName, { minLength: 1, maxLength: 6, selector: (n) => n })
  .chain((agents) =>
    fc
      .array(
        fc
          .constantFrom(...agents)
          .chain((a) => arbTaskFor(a, arbIdleTaskStatus)),
        { maxLength: 8 },
      )
      .chain((tasks) =>
        fc.record({
          session: fc.record({
            id: arbUuid,
            userRequest: fc.string({ maxLength: 32 }),
            status: fc.constant<SwarmSession['status']>(SessionStatus.Executing),
            tasks: fc.constant(tasks),
            createdAt: fc.integer({ min: 0, max: 1_000_000 }),
          }),
          agents: fc.constant(agents),
        }),
      ),
  );

/** Same shape as `arbSessionWithAgents` but at least one task is non-idle. */
export const arbActiveSessionWithAgents: fc.Arbitrary<{
  session: SwarmSession;
  agents: AgentName[];
}> = fc
  .uniqueArray(arbAgentName, { minLength: 1, maxLength: 6, selector: (n) => n })
  .chain((agents) =>
    fc
      .tuple(
        // At least one non-idle task to force `active`.
        fc.constantFrom(...agents).chain((a) => arbTaskFor(a, arbActiveTaskStatus)),
        // ...plus zero or more arbitrary tasks.
        fc.array(
          fc.constantFrom(...agents).chain((a) => arbTaskFor(a)),
          { maxLength: 5 },
        ),
      )
      .map(([forced, rest]) => ({ tasks: [forced, ...rest], agents }))
      .chain(({ tasks, agents: ag }) =>
        fc.record({
          session: fc.record({
            id: arbUuid,
            userRequest: fc.string({ maxLength: 32 }),
            status: fc.constant<SwarmSession['status']>(SessionStatus.Executing),
            tasks: fc.constant(tasks),
            createdAt: fc.integer({ min: 0, max: 1_000_000 }),
          }),
          agents: fc.constant(ag),
        }),
      ),
  );
