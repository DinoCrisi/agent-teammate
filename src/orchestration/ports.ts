/**
 * Boundary interfaces used by the orchestration engine to talk to the
 * coordinator agent, worker agents, and the skill catalogue.
 *
 * These ports live inside the `orchestration` module on purpose: the
 * engine must not import directly from `adapters` or `skills`
 * (Requirements 11.3 — only `message-bus` is allowed as a hub). The
 * wiring layer in the main process is responsible for adapting concrete
 * adapter / skill-engine instances onto these interfaces.
 *
 * Validates: Requirements 1.2, 1.3, 1.4, 9.3, 9.4
 */

import type {
  AgentId,
  AgentName,
  AgentPersona,
  Artifact,
  DeliveryBundle,
  ReviewDecision,
  SessionId,
  SkillId,
  SkillIndexEntry,
  SwarmSession,
  TaskNode,
} from '../shared/types';

// ---------------------------------------------------------------------------
// Decomposition
// ---------------------------------------------------------------------------

/**
 * Stripped-down task description returned by the coordinator before the
 * engine assigns IDs and statuses. Each field has the same semantics as
 * the corresponding field on {@link TaskNode}.
 */
export interface TaskTemplate {
  readonly goal: string;
  readonly input: unknown;
  readonly suggestedAgent: AgentName;
  /** Optional parent task id for nested decomposition. */
  readonly parentId?: string;
}

/**
 * Phase 1 — coordinator sees only the *Skill Index* (id + name +
 * description), per Requirement 9.3.
 */
export interface SkillSelectionRequest {
  readonly sessionId: SessionId;
  readonly userRequest: string;
  readonly skillIndex: readonly SkillIndexEntry[];
}

export interface SkillSelectionResult {
  /** Subset of the supplied index ids the coordinator wishes to consult. */
  readonly selectedSkillIds: readonly SkillId[];
}

/** Body of a single skill, resolved on demand. */
export interface SkillBody {
  readonly id: SkillId;
  readonly body: string;
}

/**
 * Phase 2 — coordinator now sees the full SKILL.md body for each
 * selected skill, per Requirement 9.4. Bodies of un-selected skills
 * MUST NOT appear here.
 */
export interface DecompositionRequest {
  readonly sessionId: SessionId;
  readonly userRequest: string;
  readonly skillBodies: readonly SkillBody[];
}

export interface DecompositionResult {
  readonly tasks: readonly TaskTemplate[];
}

// ---------------------------------------------------------------------------
// Coordinator port
// ---------------------------------------------------------------------------

/**
 * The coordinator-facing port. The engine drives this interface in two
 * inference phases (skill selection, then decomposition) so that
 * Properties 27 / 28 (progressive disclosure of skills) hold by
 * construction.
 */
export interface CoordinatorPort {
  /** Phase 1 — pick which skills, if any, to consult. */
  selectSkills(req: SkillSelectionRequest): Promise<SkillSelectionResult>;
  /** Phase 2 — produce the task decomposition with selected bodies in scope. */
  decompose(req: DecompositionRequest): Promise<DecompositionResult>;
  /** Review a submitted task. Output is binary (approved / rejected). */
  review(task: TaskNode): Promise<ReviewDecision>;
  /** Combine approved artifacts into a single delivery bundle. */
  finalize(session: SwarmSession): Promise<DeliveryBundle>;
}

// ---------------------------------------------------------------------------
// Worker port + registry
// ---------------------------------------------------------------------------

/**
 * Static description of a registered worker agent. Execution is driven
 * externally — the engine merely tracks task state and routes
 * artifacts; it does not invoke workers itself.
 */
export interface WorkerPort {
  readonly agentId: AgentId;
  readonly agentName: AgentName;
  readonly persona: AgentPersona;
}

/** Lookup table over registered workers, supplied by the wiring layer. */
export interface WorkerRegistryPort {
  list(): readonly WorkerPort[];
  /** Resolve by agent name — the matching key for {@link TaskTemplate.suggestedAgent}. */
  findByName(name: AgentName): WorkerPort | undefined;
  /** Resolve by agent id — used to recover the sender of an artifact submission. */
  findById(id: AgentId): WorkerPort | undefined;
}

// ---------------------------------------------------------------------------
// Skill index port
// ---------------------------------------------------------------------------

/**
 * Provider for skill-index entries (Requirements 9.3 / 9.4). The engine
 * deliberately consumes only ids / names / descriptions through `list`,
 * and reads the heavy body via `loadBody` only after the coordinator
 * elects to consult a particular skill.
 */
export interface SkillIndexPort {
  /** All available skill index entries. May be empty. */
  list(): readonly SkillIndexEntry[];
  /** Read the full SKILL.md body for the given id. */
  loadBody(id: SkillId): Promise<string>;
}
