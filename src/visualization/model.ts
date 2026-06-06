/**
 * Pure derivation of the {@link VisualizationModel} from session state.
 *
 * The visualization module never reaches into other modules directly —
 * every input is data, supplied by the wiring layer (Requirement 11.3).
 * This file contains only deterministic, side-effect-free functions so
 * the property tests can exercise it directly without DOM, timers, or
 * animation frames.
 *
 * Validates: Requirements 8.1, 8.2, 8.4
 */

import {
  TaskStatus,
  type AgentName,
  type SwarmSession,
  type TaskNode,
} from '../shared/types';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Visual classification of an agent node — drives the colour ramp in
 * {@link SwarmCanvas}. Derived from the worst-case task status the
 * agent currently owns (see {@link agentStatusFromSession}).
 */
export type VisNodeStatus =
  | 'idle'        // no tasks, or every task in {unassigned, approved}
  | 'working'     // at least one assigned / in_progress task
  | 'submitted'   // all active tasks awaiting review
  | 'approved'    // all owned tasks approved (and at least one exists)
  | 'failed';     // any owned task is failed

export interface VisualizationNode {
  readonly id: AgentName;
  readonly status: VisNodeStatus;
  /** Pre-computed circular layout position; populated by `layoutNodes`. */
  readonly x: number;
  readonly y: number;
}

export interface VisualizationEdge {
  readonly from: AgentName;
  readonly to: AgentName;
  /** Number of active particles currently traversing this edge. */
  readonly count: number;
}

export interface VisualizationParticle {
  readonly id: string;
  readonly from: AgentName;
  readonly to: AgentName;
  /** Wall-clock millis at spawn time. */
  readonly startedAt: number;
}

export type VisualizationMode = 'idle' | 'active';

export interface VisualizationModel {
  readonly nodes: readonly VisualizationNode[];
  readonly edges: readonly VisualizationEdge[];
  readonly particles: readonly VisualizationParticle[];
  readonly mode: VisualizationMode;
}

/** Inputs the model derivation needs, all pure data. */
export interface DeriveModelInput {
  readonly session: SwarmSession;
  /** Every agent name the swarm should render, in stable order. */
  readonly agents: readonly AgentName[];
  /** In-flight particle list — usually owned by `<SwarmCanvas>` state. */
  readonly particles: readonly VisualizationParticle[];
  /** Optional canvas size; defaults to a 600×400 logical box. */
  readonly width?: number;
  readonly height?: number;
}

// ---------------------------------------------------------------------------
// Status derivation
// ---------------------------------------------------------------------------

/**
 * Reduce every task an agent owns down to one visual status. The
 * priority order is: failed > working > submitted > approved > idle.
 *
 * "Owns" means: `task.assigneeId === agentName` *or*, when there is no
 * assignee yet, `task.suggestedAgent === agentName`. This mirrors how
 * dispatch matches workers (Requirement 1.3).
 */
export function agentStatusFromSession(
  agent: AgentName,
  session: SwarmSession,
): VisNodeStatus {
  const owned = session.tasks.filter((t) => isOwnedBy(t, agent));
  if (owned.length === 0) return 'idle';

  if (owned.some((t) => t.status === TaskStatus.Failed)) return 'failed';
  if (owned.some((t) =>
    t.status === TaskStatus.Assigned || t.status === TaskStatus.InProgress,
  )) {
    return 'working';
  }
  if (owned.some((t) => t.status === TaskStatus.Submitted)) return 'submitted';
  if (owned.every((t) => t.status === TaskStatus.Approved)) return 'approved';
  // Mixed approved + unassigned with nothing active — idle is the right
  // colour for an agent who has no in-flight work to show.
  return 'idle';
}

function isOwnedBy(task: TaskNode, agent: AgentName): boolean {
  if (task.assigneeId !== undefined) return task.assigneeId === agent;
  return task.suggestedAgent === agent;
}

// ---------------------------------------------------------------------------
// Mode derivation (Requirement 8.4 / Property 24)
// ---------------------------------------------------------------------------

/**
 * `'idle'` iff every task in the session is `approved` or `unassigned`
 * (or there are no tasks at all). Otherwise `'active'`.
 */
export function deriveMode(session: SwarmSession): VisualizationMode {
  for (const t of session.tasks) {
    if (
      t.status !== TaskStatus.Approved &&
      t.status !== TaskStatus.Unassigned
    ) {
      return 'active';
    }
  }
  return 'idle';
}

// ---------------------------------------------------------------------------
// Edge derivation
// ---------------------------------------------------------------------------

/**
 * Aggregate live particles into edges. One edge per distinct (from, to)
 * pair, with `count` set to the number of particles riding it. The
 * relative order of distinct pairs follows their first occurrence in
 * `particles` so output is deterministic.
 */
export function deriveEdges(
  particles: readonly VisualizationParticle[],
): VisualizationEdge[] {
  const order: string[] = [];
  const counts = new Map<string, { from: AgentName; to: AgentName; count: number }>();
  for (const p of particles) {
    const key = `${p.from}\u0000${p.to}`;
    const existing = counts.get(key);
    if (existing === undefined) {
      counts.set(key, { from: p.from, to: p.to, count: 1 });
      order.push(key);
    } else {
      existing.count += 1;
    }
  }
  return order.map((k) => {
    const e = counts.get(k);
    // Defensive: should never trip because we only iterate keys we just set.
    if (e === undefined) {
      throw new Error(`deriveEdges: missing entry for key ${k}`);
    }
    return { from: e.from, to: e.to, count: e.count } satisfies VisualizationEdge;
  });
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/**
 * Deterministic circular layout. The "force-directed" presentation in
 * the design is approximated by a single-ring placement so the renderer
 * has no implicit dependency on a physics library — sufficient for the
 * required visual mapping while staying trivial to test.
 *
 * Nodes are placed clockwise starting at the top of the circle. When
 * the agent list contains a single name we centre it.
 */
export function layoutNodes(
  agents: readonly AgentName[],
  width: number,
  height: number,
): { id: AgentName; x: number; y: number }[] {
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.max(0, Math.min(width, height) / 2 - 32);
  const n = agents.length;
  if (n === 0) return [];
  if (n === 1) {
    const only = agents[0]!;
    return [{ id: only, x: cx, y: cy }];
  }
  return agents.map((id, i) => {
    const theta = (2 * Math.PI * i) / n - Math.PI / 2; // start at top
    return {
      id,
      x: cx + r * Math.cos(theta),
      y: cy + r * Math.sin(theta),
    };
  });
}

// ---------------------------------------------------------------------------
// Top-level derivation
// ---------------------------------------------------------------------------

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 400;

/**
 * Pure function that maps session + agents + particles into the
 * structure the renderer consumes.
 *
 * Property 22 — node count equals agent count, edge count equals the
 * number of currently active flows, and each node's status is the
 * status returned by {@link agentStatusFromSession}.
 *
 * Property 24 — `mode` is `'idle'` exactly when every task is in
 * `{approved, unassigned}`.
 */
export function deriveVisualizationModel(
  input: DeriveModelInput,
): VisualizationModel {
  const width = input.width ?? DEFAULT_WIDTH;
  const height = input.height ?? DEFAULT_HEIGHT;

  // Stable, dedup'd agent list — we never want two nodes with the same
  // id even if the caller passes duplicates.
  const seen = new Set<AgentName>();
  const uniqueAgents: AgentName[] = [];
  for (const a of input.agents) {
    if (!seen.has(a)) {
      seen.add(a);
      uniqueAgents.push(a);
    }
  }

  const positions = layoutNodes(uniqueAgents, width, height);
  const posIndex = new Map(positions.map((p) => [p.id, p]));

  const nodes: VisualizationNode[] = uniqueAgents.map((id) => {
    const pos = posIndex.get(id);
    return {
      id,
      status: agentStatusFromSession(id, input.session),
      x: pos?.x ?? 0,
      y: pos?.y ?? 0,
    };
  });

  return {
    nodes,
    edges: deriveEdges(input.particles),
    particles: [...input.particles],
    mode: deriveMode(input.session),
  };
}
