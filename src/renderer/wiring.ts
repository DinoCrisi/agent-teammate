/**
 * Renderer-side wiring layer.
 *
 * Adapts the user-edited `AgentConfig` list into the shapes the
 * orchestration engine expects:
 *
 *   - `WorkerRegistryPort` — every agent whose platform starts with
 *     `cli:` becomes a worker port. The agent's own id/name/persona are
 *     forwarded verbatim.
 *
 *   - `CoordinatorPort` — a deliberately tiny default coordinator: no
 *     skill selection, decomposition produces a single task whose
 *     `suggestedAgent` is the first registered worker, review is
 *     automatic, and finalize concatenates artifacts. This is the
 *     bring-your-own-LLM-coordinator placeholder; richer coordinators
 *     can swap in via `wireSwarm({ coordinator })`.
 *
 *   - Auto-progression — subscribes to the bus so that when an artifact
 *     is submitted the coordinator's review and (when all tasks are
 *     approved) finalize fire automatically. Without this the user
 *     would have to manually call those engine methods.
 *
 * The renderer does **not** import from `adapters` — the wiring at this
 * layer goes through the `cli-bridge` IPC instead, and the adapters
 * module remains a peer of the orchestration engine for the cloud-API
 * code path.
 */

import type { MessageBus } from '../message-bus';
import {
  createOrchestrationEngine,
  type OrchestrationEngine,
} from '../orchestration';
import type {
  CoordinatorPort,
  DecompositionRequest,
  DecompositionResult,
  SkillIndexPort,
  SkillSelectionRequest,
  SkillSelectionResult,
  WorkerPort,
  WorkerRegistryPort,
} from '../orchestration/ports';
import type {
  AgentConfig,
  AgentName,
  Artifact,
  DeliveryBundle,
  ReviewDecision,
  SwarmSession,
  TaskNode,
} from '../shared/types';
import { startCliWorkerDriver } from './cli-worker';
import { buildClaudeCodeCoordinator } from './coordinator-claude';
import { buildApiCoordinator } from './coordinator-api';
import { buildAdapterCoordinator } from './coordinator-adapter';
import { detectCli } from './cli-bridge';
import { makeSkillIndex } from '../orchestration/test-stubs';
import { createClaudeCodeAdapter } from '../adapters/impl/claude-code';
import { createCodexAdapter } from '../adapters/impl/codex';
import { createHermesAdapter } from '../adapters/impl/hermes';
import { createOpenClawAdapter } from '../adapters/impl/openclaw';

const CLI_PLATFORM_PREFIX = 'cli:';

/** All CLI agents OR API agents with a configured key are eligible workers. */
function buildWorkerPorts(agents: readonly AgentConfig[]): WorkerPort[] {
  return agents
    .filter(
      (a) =>
        a.platform.startsWith(CLI_PLATFORM_PREFIX) ||
        a.api.apiKey.trim().length > 0,
    )
    .map((a) => ({
      agentId: a.id,
      agentName: a.name,
      persona: a.persona,
    }));
}

/**
 * Prefer Claude Code CLI as coordinator when available on PATH.
 */
export async function resolveCoordinator(
  agents: readonly AgentConfig[],
): Promise<CoordinatorPort | undefined> {
  const workerPorts = buildWorkerPorts(agents);
  if (workerPorts.length === 0) return undefined;

  // Priority 1: Agent explicitly marked as coordinator.
  const designatedCoordinator = agents.find((a) => a.isCoordinator);
  if (designatedCoordinator !== undefined) {
    const adapter = buildAdapterForAgent(designatedCoordinator);
    if (adapter !== undefined) {
      return buildAdapterCoordinator({ adapter, workers: workerPorts });
    }
  }

  // Priority 2: Claude Code CLI on PATH.
  try {
    const clis = await detectCli();
    const claude = clis.find((c) => c.id === 'claude' && c.available);
    if (claude !== undefined) {
      return buildClaudeCodeCoordinator({ workers: workerPorts });
    }
  } catch { /* fall through */ }

  // Priority 3: Any agent with a configured API key (try each).
  for (const agent of agents) {
    const adapter = buildAdapterForAgent(agent);
    if (adapter !== undefined) {
      return buildAdapterCoordinator({ adapter, workers: workerPorts });
    }
  }

  // Priority 4: stub.
  return undefined;
}

/** Build an AgentAdapter for the given config, or undefined if no API key. */
function buildAdapterForAgent(
  agent: AgentConfig,
): ReturnType<typeof createClaudeCodeAdapter> | undefined {
  const key = agent.api.apiKey.trim();
  if (key.length === 0) return undefined;
  const cfg = {
    apiKey: key,
    model: agent.api.model.length > 0 ? agent.api.model : undefined,
    baseUrl: agent.api.baseUrl.length > 0 ? agent.api.baseUrl : undefined,
  };
  switch (agent.platform) {
    case 'claude-code':
      return createClaudeCodeAdapter(cfg);
    case 'codex':
      return createCodexAdapter(cfg);
    case 'hermes':
      return createHermesAdapter(cfg);
    case 'openclaw':
      return createOpenClawAdapter(cfg);
    default:
      // For 'cli:claude' / 'cli:codex' etc, map the CLI platform to the API adapter.
      if (agent.platform.startsWith('cli:')) {
        const cliId = agent.platform.slice(4);
        if (cliId === 'claude' || cliId === 'claude-code') {
          return createClaudeCodeAdapter(cfg);
        }
        if (cliId === 'codex' || cliId === 'opencode') {
          return createCodexAdapter(cfg);
        }
        if (cliId === 'hermes') {
          return createHermesAdapter(cfg);
        }
        // Default: try OpenAI-compatible (works for Groq, DeepSeek, Ollama, etc.)
        return createCodexAdapter(cfg);
      }
      return undefined;
  }
}

export interface WireSwarmInput {
  readonly bus: MessageBus;
  readonly agents: readonly AgentConfig[];
  readonly coordinator?: CoordinatorPort;
  readonly skillIndex?: SkillIndexPort;
}

export interface WiredSwarm {
  readonly engine: OrchestrationEngine;
  readonly workers: WorkerRegistryPort;
  /** Tear down all bus subscriptions wired by this call. */
  readonly dispose: () => void;
}

/**
 * Build a fresh orchestration engine, register CLI workers, and turn on
 * the auto-progression subscriber. Returns a disposer the caller should
 * invoke before re-wiring (e.g. when the user edits the agent list).
 */
export function wireSwarm(input: WireSwarmInput): WiredSwarm {
  const { bus, agents } = input;

  const execAgents = agents.filter(
    (a) =>
      a.platform.startsWith(CLI_PLATFORM_PREFIX) ||
      a.api.apiKey.trim().length > 0,
  );
  const workerPorts = buildWorkerPorts(agents);
  const workers: WorkerRegistryPort = {
    list: () => workerPorts,
    findByName: (name: AgentName) => workerPorts.find((w) => w.agentName === name),
    findById: (id: string) => workerPorts.find((w) => w.agentId === id),
  };

  // Default coordinator: pick the first registered worker as suggestedAgent.
  const coordinator: CoordinatorPort =
    input.coordinator ?? buildDefaultCoordinator(workerPorts);
  const skillIndex: SkillIndexPort = input.skillIndex ?? makeSkillIndex();

  // Register a queue per CLI agent so @-mentions can reach them
  // (Property 12). Without this, MentionChannel would always say
  // "agent not found".
  for (const a of execAgents) bus.registerAgent(a.name);

  const engine = createOrchestrationEngine({
    bus,
    coordinator,
    workers,
    skillIndex,
  });

  // Drive `task_dispatch` events into local CLI runs.
  const stopCliDriver = startCliWorkerDriver(bus, engine, execAgents);

  // Auto-progression: as soon as a session is created, decompose +
  // dispatch it; on artifact_submit, run review; once all tasks are
  // approved, finalize.
  const autoSub = subscribeAutoProgression(bus, engine);

  return {
    engine,
    workers,
    dispose: () => {
      stopCliDriver();
      autoSub();
      for (const a of execAgents) bus.unregisterAgent(a.name);
    },
  };
}

// ---------------------------------------------------------------------------
// Default coordinator — single-task hand-off to the first worker
// ---------------------------------------------------------------------------

function buildDefaultCoordinator(workers: readonly WorkerPort[]): CoordinatorPort {
  return {
    async selectSkills(_req: SkillSelectionRequest): Promise<SkillSelectionResult> {
      return { selectedSkillIds: [] };
    },
    async decompose(req: DecompositionRequest): Promise<DecompositionResult> {
      if (workers.length === 0) return { tasks: [] };
      // Single task: route the verbatim user request to the first worker.
      return {
        tasks: [
          {
            goal: req.userRequest,
            input: null,
            suggestedAgent: workers[0]!.agentName,
          },
        ],
      };
    },
    async review(_task: TaskNode): Promise<ReviewDecision> {
      return { kind: 'approved' };
    },
    async finalize(session: SwarmSession): Promise<DeliveryBundle> {
      return {
        sessionId: session.id,
        summary: summarizeSession(session),
        artifacts: session.tasks
          .map((t) => t.artifact)
          .filter((a): a is Artifact => a !== undefined),
        deliveredAt: Date.now(),
      };
    },
  };
}

function summarizeSession(session: SwarmSession): string {
  const parts: string[] = [];
  for (const t of session.tasks) {
    const text = artifactToText(t.artifact);
    if (text.length > 0) parts.push(text);
  }
  return parts.join('\n\n').trim() || '（无产物）';
}

function artifactToText(artifact: Artifact | undefined): string {
  if (artifact === undefined) return '';
  const c = artifact.content;
  if (typeof c === 'string') return c;
  try {
    return JSON.stringify(c);
  } catch {
    return String(c);
  }
}

// ---------------------------------------------------------------------------
// Auto-progression subscriber
// ---------------------------------------------------------------------------

function subscribeAutoProgression(
  bus: MessageBus,
  engine: OrchestrationEngine,
): () => void {
  // 1. session_created → decomposeSession + dispatch.
  const offCreated = bus.subscribe({ kind: 'status' }, (msg) => {
    const payload = msg.payload as { event?: string; sessionId?: string } | undefined;
    if (payload?.event !== 'session_created') return;
    const sessionId = payload.sessionId;
    if (typeof sessionId !== 'string') return;
    void (async () => {
      try {
        await engine.decomposeSession(sessionId);
        engine.dispatch(sessionId);
      } catch (err) {
        console.warn('[wiring] auto-decompose failed', err);
      }
    })();
  });

  // 2. artifact_submit → review the task; if all approved, finalize.
  const offSubmit = bus.subscribe({ kind: 'artifact_submit' }, (msg) => {
    const payload = msg.payload as { taskId?: string } | undefined;
    const taskId = payload?.taskId;
    if (typeof taskId !== 'string') return;
    void (async () => {
      try {
        const session = await engine.reviewTask(taskId);
        const allApproved =
          session.tasks.length > 0 &&
          session.tasks.every((t) => t.status === 'approved');
        if (allApproved) {
          await engine.finalize(session.id);
        }
      } catch (err) {
        console.warn('[wiring] auto-review/finalize failed', err);
      }
    })();
  });

  return () => {
    offCreated();
    offSubmit();
  };
}
