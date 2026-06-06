/**
 * Test-only stubs for the orchestration engine's ports.
 *
 * Lives outside `*.test.ts` so multiple property tests can share it
 * without duplicating boilerplate. None of these helpers are exposed
 * from the module's public `index.ts`.
 */

import type {
  AgentName,
  Artifact,
  DeliveryBundle,
  ReviewDecision,
  SkillId,
  SkillIndexEntry,
  SwarmSession,
  TaskNode,
} from '../shared/types';
import type {
  CoordinatorPort,
  DecompositionRequest,
  DecompositionResult,
  SkillIndexPort,
  SkillSelectionRequest,
  SkillSelectionResult,
  TaskTemplate,
  WorkerPort,
  WorkerRegistryPort,
} from './ports';

// ---------------------------------------------------------------------------
// Worker registry
// ---------------------------------------------------------------------------

/** Build an in-memory worker registry from an explicit list. */
export function makeWorkerRegistry(workers: readonly WorkerPort[]): WorkerRegistryPort {
  return {
    list: () => workers,
    findByName: (name: AgentName) => workers.find((w) => w.agentName === name),
    findById: (id: string) => workers.find((w) => w.agentId === id),
  };
}

// ---------------------------------------------------------------------------
// Coordinator stub
// ---------------------------------------------------------------------------

export interface CoordinatorStubConfig {
  /** Skill ids the coordinator will request bodies for in phase 1. */
  readonly selectedSkillIds?: readonly SkillId[];
  /** Templates returned by `decompose`. */
  readonly decomposition?: readonly TaskTemplate[];
  /** Decisions used by `review`, keyed by task id. Defaults to `approved`. */
  readonly reviewDecisions?: Readonly<Record<string, ReviewDecision>>;
  /** Override the bundle produced by `finalize`. */
  readonly delivery?: (session: SwarmSession) => DeliveryBundle;
  /** Spy hooks so tests can assert call patterns. */
  readonly onSelectSkills?: (req: SkillSelectionRequest) => void;
  readonly onDecompose?: (req: DecompositionRequest) => void;
}

/**
 * Build a programmable {@link CoordinatorPort}. Reasonable defaults make
 * it usable as `makeCoordinator()` for tests that only care about the
 * happy path.
 */
export function makeCoordinator(config: CoordinatorStubConfig = {}): CoordinatorPort {
  return {
    async selectSkills(req: SkillSelectionRequest): Promise<SkillSelectionResult> {
      config.onSelectSkills?.(req);
      return { selectedSkillIds: config.selectedSkillIds ?? [] };
    },
    async decompose(req: DecompositionRequest): Promise<DecompositionResult> {
      config.onDecompose?.(req);
      return { tasks: config.decomposition ?? [] };
    },
    async review(task: TaskNode): Promise<ReviewDecision> {
      const explicit = config.reviewDecisions?.[task.id];
      if (explicit !== undefined) return explicit;
      return { kind: 'approved' };
    },
    async finalize(session: SwarmSession): Promise<DeliveryBundle> {
      if (config.delivery !== undefined) return config.delivery(session);
      const artifacts: Artifact[] = session.tasks
        .map((t) => t.artifact)
        .filter((a): a is Artifact => a !== undefined);
      return {
        sessionId: session.id,
        summary: `Delivery for session ${session.id}`,
        artifacts,
        deliveredAt: 1,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Skill index stub
// ---------------------------------------------------------------------------

export interface SkillIndexStubConfig {
  /** Entries the coordinator may discover in phase 1. */
  readonly entries?: readonly SkillIndexEntry[];
  /** Bodies returned by `loadBody`, keyed by skill id. */
  readonly bodies?: Readonly<Record<string, string>>;
  /** Spy hooks. */
  readonly onLoadBody?: (id: SkillId) => void;
}

/**
 * Build an in-memory {@link SkillIndexPort} that records every
 * `loadBody` invocation so progressive-disclosure properties can assert
 * which bodies were read.
 */
export function makeSkillIndex(config: SkillIndexStubConfig = {}): SkillIndexPort & {
  readonly readIds: readonly SkillId[];
} {
  const readIds: SkillId[] = [];
  const port: SkillIndexPort = {
    list(): readonly SkillIndexEntry[] {
      return config.entries ?? [];
    },
    async loadBody(id: SkillId): Promise<string> {
      readIds.push(id);
      config.onLoadBody?.(id);
      return config.bodies?.[id] ?? `body-of-${id}`;
    },
  };
  return Object.assign(port, {
    get readIds(): readonly SkillId[] {
      return readIds;
    },
  });
}
