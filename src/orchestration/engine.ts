/**
 * Orchestration engine: the single source of truth for Swarm Session and
 * Task Node state.
 *
 * Owns:
 *   - session table (ID → SwarmSession)
 *   - state-machine transitions for sessions and tasks
 *   - inbound dispatch / submission / review / finalize APIs
 *   - outbound `session_created`, `task_dispatch`, `artifact_submit`,
 *     `review`, and `session_delivered` events on the message bus.
 *
 * The engine deliberately does NOT import from `adapters` or `skills` —
 * Requirement 11.3 only allows `message-bus` as a cross-module hub. The
 * coordinator, worker registry, and skill index are exposed as ports
 * defined here in `ports.ts`; the wiring layer adapts concrete
 * implementations onto those ports.
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5,
 *            2.1, 2.2, 2.3, 2.4,
 *            3.1, 3.2, 3.3, 3.4,
 *            9.3, 9.4
 */

import type { MessageBus } from '../message-bus';
import {
  SessionStatus,
  TaskStatus,
  type AgentId,
  type AgentName,
  type Artifact,
  type DeliveryBundle,
  type SessionId,
  type SkillIndexEntry,
  type SwarmMessage,
  type SwarmSession,
  type TaskId,
  type TaskNode,
} from '../shared/types';
import type {
  CoordinatorPort,
  SkillBody,
  SkillIndexPort,
  TaskTemplate,
  WorkerRegistryPort,
} from './ports';

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

/**
 * Errors the engine raises on illegal transitions or missing state.
 * Distinct from `AdapterError` / `ProtocolError` so callers can branch
 * on origin without a cause-chain dance.
 */
export class OrchestrationError extends Error {
  public readonly code: OrchestrationErrorCode;
  public readonly details: Readonly<Record<string, unknown>>;

  public constructor(
    code: OrchestrationErrorCode,
    message: string,
    details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = 'OrchestrationError';
    this.code = code;
    this.details = details;
  }
}

export type OrchestrationErrorCode =
  | 'session_not_found'
  | 'task_not_found'
  | 'illegal_transition'
  | 'invalid_decomposition'
  | 'invalid_artifact'
  | 'invalid_review';

/**
 * Public engine API. Implementations are constructed by
 * {@link createOrchestrationEngine}.
 */
export interface OrchestrationEngine {
  /** Open a new session for `userRequest`. Publishes `session_created`. */
  createSession(userRequest: string): SwarmSession;

  /**
   * Run the two-phase coordinator decomposition for `sessionId`:
   *   phase 1 — `selectSkills(skillIndex)`        (Requirement 9.3)
   *   phase 2 — `decompose(selectedSkillBodies)`  (Requirement 9.4)
   * Validates the returned task templates and replaces the session's
   * `tasks` with the resulting node list.
   */
  decomposeSession(sessionId: SessionId): Promise<SwarmSession>;

  /**
   * Match every `unassigned` task in `sessionId` against the worker
   * registry. Tasks whose `suggestedAgent` matches a registered worker
   * are moved to `assigned`; the rest stay `unassigned` (Requirement
   * 1.4). A `task_dispatch` message is published on the bus for each
   * newly-assigned task.
   */
  dispatch(sessionId: SessionId): SwarmSession;

  /** Worker hand-shake: `assigned` → `in_progress` (Requirement 2.1). */
  startTask(taskId: TaskId): SwarmSession;

  /**
   * Worker submission: `in_progress` → `submitted` and route an
   * `artifact_submit` message to the coordinator (Requirements 2.2, 2.3).
   */
  submitArtifact(taskId: TaskId, artifact: Artifact): SwarmSession;

  /** Worker error: `in_progress` → `failed`, record `errorMessage` (Req 2.4). */
  failTask(taskId: TaskId, errorMessage: string): SwarmSession;

  /**
   * Coordinator review of a `submitted` task. Approved tasks transition
   * to `approved`; rejected tasks return to `assigned` with
   * `reviewFeedback` set (Requirements 3.1, 3.2).
   */
  reviewTask(taskId: TaskId): Promise<SwarmSession>;

  /**
   * Finalize a session whose tasks are *all* `approved`. Generates a
   * delivery bundle, marks the session `delivered`, and publishes a
   * single `session_delivered` event (Requirements 3.3, 3.4).
   */
  finalize(sessionId: SessionId): Promise<SwarmSession>;

  // -- read-only accessors ------------------------------------------------

  getSession(sessionId: SessionId): SwarmSession | undefined;
  getTask(taskId: TaskId): TaskNode | undefined;
  listSessions(): readonly SwarmSession[];

  /**
   * Restore persisted sessions on startup without re-emitting lifecycle
   * events on the bus.
   */
  hydrateSessions(sessions: readonly SwarmSession[]): void;
}

export interface CreateOrchestrationEngineOptions {
  readonly bus: MessageBus;
  readonly coordinator: CoordinatorPort;
  readonly workers: WorkerRegistryPort;
  readonly skillIndex: SkillIndexPort;
  /** Wall-clock provider, defaults to `Date.now`. Injectable for tests. */
  readonly now?: () => number;
  /**
   * Source of fresh, pairwise-distinct identifiers. Defaults to
   * `crypto.randomUUID()` when available; tests inject a deterministic
   * generator. Generated values must be non-empty strings.
   */
  readonly idGenerator?: () => string;
  /** Coordinator agent name used as receiver for routed messages. */
  readonly coordinatorName?: AgentName;
}

// ---------------------------------------------------------------------------
// Lifecycle event payloads (kind = 'status')
// ---------------------------------------------------------------------------

interface LifecycleEventPayload {
  readonly event: 'session_created' | 'session_delivered';
  readonly sessionId: SessionId;
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

const DEFAULT_COORDINATOR: AgentName = '@coordinator';
const SYSTEM_SENDER: AgentName = '@system';

/**
 * Build an isolated orchestration engine. Each instance owns its own
 * session table; tests routinely construct multiple engines in a single
 * process without state bleed.
 */
export function createOrchestrationEngine(
  options: CreateOrchestrationEngineOptions,
): OrchestrationEngine {
  const { bus, coordinator, workers, skillIndex } = options;
  const now = options.now ?? Date.now;
  const idGenerator = options.idGenerator ?? defaultIdGenerator();
  const coordinatorName = options.coordinatorName ?? DEFAULT_COORDINATOR;

  const sessions = new Map<SessionId, SwarmSession>();
  const taskIndex = new Map<TaskId, SessionId>();

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  function nextId(): string {
    const id = idGenerator();
    if (typeof id !== 'string' || id.length === 0) {
      throw new OrchestrationError(
        'illegal_transition',
        'idGenerator returned a non-string or empty identifier',
      );
    }
    return id;
  }

  function getSessionOrThrow(sessionId: SessionId): SwarmSession {
    const s = sessions.get(sessionId);
    if (s === undefined) {
      throw new OrchestrationError(
        'session_not_found',
        `session ${sessionId} not found`,
        { sessionId },
      );
    }
    return s;
  }

  function getTaskAndSession(taskId: TaskId): { session: SwarmSession; task: TaskNode } {
    const sessionId = taskIndex.get(taskId);
    if (sessionId === undefined) {
      throw new OrchestrationError('task_not_found', `task ${taskId} not found`, {
        taskId,
      });
    }
    const session = getSessionOrThrow(sessionId);
    const task = session.tasks.find((t) => t.id === taskId);
    if (task === undefined) {
      // session table and task index disagree — should never happen.
      throw new OrchestrationError('task_not_found', `task ${taskId} missing in session ${sessionId}`, {
        taskId,
        sessionId,
      });
    }
    return { session, task };
  }

  function mutateTask(taskId: TaskId, mutator: (t: TaskNode) => TaskNode): SwarmSession {
    const { session, task } = getTaskAndSession(taskId);
    const updated = mutator(task);
    const newTasks = session.tasks.map((t) => (t.id === taskId ? updated : t));
    const newSession: SwarmSession = { ...session, tasks: newTasks };
    sessions.set(session.id, newSession);
    return newSession;
  }

  function mutateSession(
    sessionId: SessionId,
    mutator: (s: SwarmSession) => SwarmSession,
  ): SwarmSession {
    const s = getSessionOrThrow(sessionId);
    const updated = mutator(s);
    sessions.set(sessionId, updated);
    return updated;
  }

  function publishLifecycle(
    event: LifecycleEventPayload['event'],
    sessionId: SessionId,
  ): void {
    const msg: SwarmMessage = {
      sender: SYSTEM_SENDER,
      receiver: coordinatorName,
      sessionId,
      kind: 'status',
      payload: { event, sessionId } satisfies LifecycleEventPayload,
      timestamp: now(),
    };
    bus.publish(msg);
  }

  function publishTaskDispatch(
    sessionId: SessionId,
    task: TaskNode,
    receiver: AgentName,
  ): void {
    const msg: SwarmMessage = {
      sender: coordinatorName,
      receiver,
      sessionId,
      kind: 'task_dispatch',
      payload: {
        taskId: task.id,
        goal: task.goal,
        input: task.input,
      },
      timestamp: now(),
    };
    bus.publish(msg);
  }

  function publishArtifactSubmit(
    session: SwarmSession,
    task: TaskNode,
    artifact: Artifact,
    sender: AgentName,
  ): void {
    const msg: SwarmMessage = {
      sender,
      receiver: coordinatorName,
      sessionId: session.id,
      kind: 'artifact_submit',
      payload: {
        taskId: task.id,
        artifact,
      },
      timestamp: now(),
    };
    bus.publish(msg);
  }

  function publishReview(
    session: SwarmSession,
    task: TaskNode,
    decision: 'approved' | 'rejected',
    feedback?: string,
  ): void {
    const msg: SwarmMessage = {
      sender: coordinatorName,
      receiver: task.assigneeId !== undefined
        ? (workers.findById(task.assigneeId)?.agentName ?? task.suggestedAgent)
        : task.suggestedAgent,
      sessionId: session.id,
      kind: 'review',
      payload: {
        taskId: task.id,
        decision,
        feedback,
      },
      timestamp: now(),
    };
    bus.publish(msg);
  }

  function deriveSessionStatus(tasks: readonly TaskNode[]): SessionStatus {
    if (tasks.length === 0) return SessionStatus.Decomposing;
    const allApproved = tasks.every((t) => t.status === TaskStatus.Approved);
    if (allApproved) return SessionStatus.Reviewing;
    const allTerminal = tasks.every(
      (t) => t.status === TaskStatus.Submitted || t.status === TaskStatus.Approved,
    );
    if (allTerminal) return SessionStatus.Reviewing;
    const anyInProgress = tasks.some((t) => t.status === TaskStatus.InProgress);
    if (anyInProgress) return SessionStatus.Executing;
    const anyAssigned = tasks.some((t) => t.status === TaskStatus.Assigned);
    if (anyAssigned) return SessionStatus.Dispatching;
    return SessionStatus.Decomposing;
  }

  // -------------------------------------------------------------------------
  // 8.1 — createSession
  // -------------------------------------------------------------------------

  function createSession(userRequest: string): SwarmSession {
    const id: SessionId = nextId();
    const session: SwarmSession = {
      id,
      userRequest,
      status: SessionStatus.Created,
      tasks: [],
      createdAt: now(),
    };
    sessions.set(id, session);
    publishLifecycle('session_created', id);
    return session;
  }

  // -------------------------------------------------------------------------
  // 8.2 — decomposeSession (with progressive skill disclosure)
  // -------------------------------------------------------------------------

  async function decomposeSession(sessionId: SessionId): Promise<SwarmSession> {
    const session = getSessionOrThrow(sessionId);
    if (
      session.status !== SessionStatus.Created &&
      session.status !== SessionStatus.Decomposing
    ) {
      throw new OrchestrationError(
        'illegal_transition',
        `cannot decompose session in status ${session.status}`,
        { sessionId, status: session.status },
      );
    }

    // Mark `decomposing` before any inference (Requirement 9.3 says skill
    // index must precede bodies during created/decomposing).
    let decomposing: SwarmSession = { ...session, status: SessionStatus.Decomposing };
    sessions.set(sessionId, decomposing);

    // Phase 1 — coordinator sees the *index only* (no bodies). This is
    // the only inference call permitted to access skills before the
    // coordinator has chosen which to consult (Property 27).
    const skillIndexEntries: readonly SkillIndexEntry[] = skillIndex.list();
    const selection = await coordinator.selectSkills({
      sessionId,
      userRequest: session.userRequest,
      skillIndex: skillIndexEntries,
    });

    // Phase 2 — load *only* selected bodies and pass them in. Un-selected
    // bodies are never read (Property 28 / Requirement 9.4).
    const selectedIds = dedup(selection.selectedSkillIds).filter((id) =>
      skillIndexEntries.some((e) => e.id === id),
    );
    const skillBodies: SkillBody[] = [];
    for (const id of selectedIds) {
      skillBodies.push({ id, body: await skillIndex.loadBody(id) });
    }

    const decomposition = await coordinator.decompose({
      sessionId,
      userRequest: session.userRequest,
      skillBodies,
    });

    const tasks = validateAndMaterializeTasks(decomposition.tasks);
    for (const t of tasks) taskIndex.set(t.id, sessionId);

    decomposing = { ...decomposing, tasks, status: SessionStatus.Dispatching };
    sessions.set(sessionId, decomposing);
    return decomposing;
  }

  function validateAndMaterializeTasks(
    templates: readonly TaskTemplate[],
  ): TaskNode[] {
    const out: TaskNode[] = [];
    for (let i = 0; i < templates.length; i += 1) {
      const t = templates[i];
      if (t === undefined) {
        throw new OrchestrationError(
          'invalid_decomposition',
          `task template at index ${i} is undefined`,
        );
      }
      if (typeof t.goal !== 'string' || t.goal.length === 0) {
        throw new OrchestrationError(
          'invalid_decomposition',
          `task template ${i}.goal must be a non-empty string`,
        );
      }
      if (typeof t.suggestedAgent !== 'string' || t.suggestedAgent.length === 0) {
        throw new OrchestrationError(
          'invalid_decomposition',
          `task template ${i}.suggestedAgent must be a non-empty string`,
        );
      }
      // `input` may be any JSON-shaped value, but it must be present
      // (i.e. distinguishable from the field being missing).
      if (!('input' in t)) {
        throw new OrchestrationError(
          'invalid_decomposition',
          `task template ${i}.input is required`,
        );
      }
      const node: TaskNode = {
        id: nextId() as TaskId,
        goal: t.goal,
        input: t.input,
        suggestedAgent: t.suggestedAgent,
        status: TaskStatus.Unassigned,
      };
      if (t.parentId !== undefined) {
        (node as { parentId?: TaskId }).parentId = t.parentId;
      }
      out.push(node);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // 8.3 — dispatch
  // -------------------------------------------------------------------------

  function dispatch(sessionId: SessionId): SwarmSession {
    let session = getSessionOrThrow(sessionId);

    const newTasks: TaskNode[] = session.tasks.map((task) => {
      if (task.status !== TaskStatus.Unassigned) return task;
      const worker = workers.findByName(task.suggestedAgent);
      if (worker === undefined) {
        // Requirement 1.4 — leave unassigned, do not invent an assignee.
        return task;
      }
      // Requirement 1.5 — set assignee, status, and timestamp atomically.
      return {
        ...task,
        assigneeId: worker.agentId,
        status: TaskStatus.Assigned,
        assignedAt: now(),
      };
    });

    session = {
      ...session,
      tasks: newTasks,
      status: deriveSessionStatus(newTasks),
    };
    sessions.set(sessionId, session);

    // Emit task_dispatch messages for newly-assigned tasks.
    for (const t of newTasks) {
      if (t.status === TaskStatus.Assigned && t.assigneeId !== undefined) {
        const worker = workers.findById(t.assigneeId);
        if (worker !== undefined) {
          publishTaskDispatch(sessionId, t, worker.agentName);
        }
      }
    }
    return session;
  }

  // -------------------------------------------------------------------------
  // 8.4 — worker execution flow
  // -------------------------------------------------------------------------

  function startTask(taskId: TaskId): SwarmSession {
    return mutateTask(taskId, (task) => {
      if (task.status !== TaskStatus.Assigned) {
        throw new OrchestrationError(
          'illegal_transition',
          `cannot start task ${taskId} in status ${task.status}`,
          { taskId, status: task.status },
        );
      }
      return { ...task, status: TaskStatus.InProgress };
    });
  }

  function submitArtifact(taskId: TaskId, artifact: Artifact): SwarmSession {
    validateArtifact(artifact);
    let session: SwarmSession | undefined;
    let updatedTask: TaskNode | undefined;
    let assigneeName: AgentName | undefined;

    const next = mutateTask(taskId, (task) => {
      if (task.status !== TaskStatus.InProgress) {
        throw new OrchestrationError(
          'illegal_transition',
          `cannot submit artifact for task ${taskId} in status ${task.status}`,
          { taskId, status: task.status },
        );
      }
      const replaced: TaskNode = { ...task, status: TaskStatus.Submitted, artifact };
      updatedTask = replaced;
      assigneeName =
        task.assigneeId !== undefined
          ? workers.findById(task.assigneeId)?.agentName
          : undefined;
      return replaced;
    });
    session = next;
    // After the state transition lands in the table, emit the routed
    // message — exactly once (Property 6).
    if (updatedTask !== undefined && session !== undefined) {
      publishArtifactSubmit(
        session,
        updatedTask,
        artifact,
        assigneeName ?? updatedTask.suggestedAgent,
      );
    }
    // Recompute session-level status post-mutation.
    if (session !== undefined) {
      const status = deriveSessionStatus(session.tasks);
      session = { ...session, status };
      sessions.set(session.id, session);
    }
    return session as SwarmSession;
  }

  function failTask(taskId: TaskId, errorMessage: string): SwarmSession {
    return mutateTask(taskId, (task) => {
      if (task.status !== TaskStatus.InProgress) {
        throw new OrchestrationError(
          'illegal_transition',
          `cannot fail task ${taskId} in status ${task.status}`,
          { taskId, status: task.status },
        );
      }
      return { ...task, status: TaskStatus.Failed, errorMessage };
    });
  }

  function validateArtifact(artifact: Artifact): void {
    if (typeof artifact !== 'object' || artifact === null) {
      throw new OrchestrationError('invalid_artifact', 'artifact must be an object');
    }
    if (!('content' in artifact)) {
      throw new OrchestrationError('invalid_artifact', 'artifact.content is required');
    }
    if (typeof artifact.log !== 'string') {
      throw new OrchestrationError('invalid_artifact', 'artifact.log must be a string');
    }
    if (typeof artifact.tokensUsed !== 'number' || !Number.isFinite(artifact.tokensUsed)) {
      throw new OrchestrationError(
        'invalid_artifact',
        'artifact.tokensUsed must be a finite number',
      );
    }
  }

  // -------------------------------------------------------------------------
  // 8.5 — review
  // -------------------------------------------------------------------------

  async function reviewTask(taskId: TaskId): Promise<SwarmSession> {
    const { task } = getTaskAndSession(taskId);
    if (task.status !== TaskStatus.Submitted) {
      throw new OrchestrationError(
        'illegal_transition',
        `cannot review task ${taskId} in status ${task.status}`,
        { taskId, status: task.status },
      );
    }

    const decision = await coordinator.review(task);

    if (decision.kind === 'approved') {
      const session = mutateTask(taskId, (t) => ({ ...t, status: TaskStatus.Approved }));
      const refreshed: SwarmSession = {
        ...session,
        status: deriveSessionStatus(session.tasks),
      };
      sessions.set(session.id, refreshed);
      const updated = refreshed.tasks.find((t) => t.id === taskId);
      if (updated !== undefined) publishReview(refreshed, updated, 'approved');
      return refreshed;
    }

    if (decision.kind === 'rejected') {
      const feedback = decision.feedback;
      if (typeof feedback !== 'string' || feedback.length === 0) {
        throw new OrchestrationError(
          'invalid_review',
          'rejected review must carry non-empty feedback',
          { taskId },
        );
      }
      const session = mutateTask(taskId, (t) => ({
        ...t,
        status: TaskStatus.Assigned,
        reviewFeedback: feedback,
      }));
      const refreshed: SwarmSession = {
        ...session,
        status: deriveSessionStatus(session.tasks),
      };
      sessions.set(session.id, refreshed);
      const updated = refreshed.tasks.find((t) => t.id === taskId);
      if (updated !== undefined) publishReview(refreshed, updated, 'rejected', feedback);
      return refreshed;
    }

    // Property 8 — review decision must be exactly one of {approved, rejected}.
    throw new OrchestrationError(
      'invalid_review',
      `review decision must be approved or rejected, got ${(decision as { kind: string }).kind}`,
      { taskId },
    );
  }

  // -------------------------------------------------------------------------
  // 8.6 — finalize
  // -------------------------------------------------------------------------

  async function finalize(sessionId: SessionId): Promise<SwarmSession> {
    const session = getSessionOrThrow(sessionId);
    if (session.status === SessionStatus.Delivered) {
      throw new OrchestrationError(
        'illegal_transition',
        `session ${sessionId} is already delivered`,
        { sessionId },
      );
    }
    if (session.tasks.length === 0) {
      throw new OrchestrationError(
        'illegal_transition',
        `cannot finalize session ${sessionId} with no tasks`,
        { sessionId },
      );
    }
    const allApproved = session.tasks.every((t) => t.status === TaskStatus.Approved);
    if (!allApproved) {
      throw new OrchestrationError(
        'illegal_transition',
        `cannot finalize session ${sessionId}: not every task is approved`,
        {
          sessionId,
          statuses: session.tasks.map((t) => t.status),
        },
      );
    }

    const delivery: DeliveryBundle = await coordinator.finalize(session);
    if (typeof delivery !== 'object' || delivery === null) {
      throw new OrchestrationError(
        'illegal_transition',
        `coordinator.finalize returned a non-object delivery for ${sessionId}`,
      );
    }
    const delivered: SwarmSession = {
      ...session,
      status: SessionStatus.Delivered,
      delivery,
    };
    sessions.set(sessionId, delivered);
    publishLifecycle('session_delivered', sessionId);
    return delivered;
  }

  // -------------------------------------------------------------------------
  // Read-only accessors
  // -------------------------------------------------------------------------

  function getSession(sessionId: SessionId): SwarmSession | undefined {
    return sessions.get(sessionId);
  }

  function getTask(taskId: TaskId): TaskNode | undefined {
    const sessionId = taskIndex.get(taskId);
    if (sessionId === undefined) return undefined;
    return sessions.get(sessionId)?.tasks.find((t) => t.id === taskId);
  }

  function listSessions(): readonly SwarmSession[] {
    return [...sessions.values()];
  }

  function hydrateSessions(incoming: readonly SwarmSession[]): void {
    for (const session of incoming) {
      sessions.set(session.id, session);
      for (const task of session.tasks) {
        taskIndex.set(task.id, session.id);
      }
    }
  }

  return {
    createSession,
    decomposeSession,
    dispatch,
    startTask,
    submitArtifact,
    failTask,
    reviewTask,
    finalize,
    getSession,
    getTask,
    listSessions,
    hydrateSessions,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dedup<T>(items: readonly T[]): T[] {
  const seen = new Set<T>();
  const out: T[] = [];
  for (const it of items) {
    if (seen.has(it)) continue;
    seen.add(it);
    out.push(it);
  }
  return out;
}

/**
 * Default identifier source. Uses `crypto.randomUUID` when present
 * (Node ≥ 14.17, every modern browser); falls back to a counter +
 * random suffix otherwise.
 */
function defaultIdGenerator(): () => string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (crypto && typeof crypto.randomUUID === 'function') {
    return () => crypto.randomUUID!();
  }
  let counter = 0;
  return () => {
    counter += 1;
    const rand = Math.random().toString(36).slice(2, 10);
    return `id-${counter}-${rand}`;
  };
}

// Re-export AgentId so consumers don't need a separate import path.
export type { AgentId };
