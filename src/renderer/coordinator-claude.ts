/**
 * Claude Code CLI coordinator — decompose, review, and finalize via
 * `claude -p` (same IPC path as workers).
 *
 * Falls back gracefully when JSON parsing fails (caller should use stub).
 *
 * Validates: Requirements 1.2, 3.1, 12.4
 */

import type {
  CoordinatorPort,
  DecompositionRequest,
  DecompositionResult,
  SkillSelectionRequest,
  SkillSelectionResult,
  TaskTemplate,
  WorkerPort,
} from '../orchestration/ports';
import type {
  AgentName,
  Artifact,
  DeliveryBundle,
  ReviewDecision,
  SkillId,
  SwarmSession,
  TaskNode,
} from '../shared/types';
import { runCli } from './cli-bridge';

const COORDINATOR_SYSTEM = `You are the Coordinator Agent in an Agent Swarm Framework.
Respond with JSON only — no markdown fences, no commentary outside the JSON object.`;

export interface ClaudeCoordinatorOptions {
  readonly workers: readonly WorkerPort[];
  readonly model?: string;
}

export function buildClaudeCodeCoordinator(
  options: ClaudeCoordinatorOptions,
): CoordinatorPort {
  const workerNames = options.workers.map((w) => w.agentName);
  const model = options.model;

  return {
    async selectSkills(req: SkillSelectionRequest): Promise<SkillSelectionResult> {
      if (req.skillIndex.length === 0) return { selectedSkillIds: [] };
      const prompt = [
        'Pick skill ids that may help decompose this user request.',
        'Return JSON: {"selectedSkillIds":["id1","id2"]}',
        '',
        `User request: ${req.userRequest}`,
        '',
        'Skill index:',
        JSON.stringify(req.skillIndex, null, 2),
      ].join('\n');
      try {
        const raw = await runClaude(prompt, COORDINATOR_SYSTEM, model);
        const parsed = parseJsonObject(raw);
        const ids = parsed.selectedSkillIds;
        if (!Array.isArray(ids)) return { selectedSkillIds: [] };
        const valid = new Set(req.skillIndex.map((e) => e.id));
        return {
          selectedSkillIds: ids.filter(
            (id): id is SkillId => typeof id === 'string' && valid.has(id),
          ),
        };
      } catch {
        return { selectedSkillIds: [] };
      }
    },

    async decompose(req: DecompositionRequest): Promise<DecompositionResult> {
      const agents =
        workerNames.length > 0
          ? workerNames.join(', ')
          : '@worker (use any registered worker name)';
      const skillBlock =
        req.skillBodies.length > 0
          ? `\n\nRelevant skills:\n${req.skillBodies.map((s) => `--- ${s.id} ---\n${s.body}`).join('\n\n')}`
          : '';
      const prompt = [
        'Decompose the user request into 1–5 subtasks for worker agents.',
        'Return JSON: {"tasks":[{"goal":"...","input":null,"suggestedAgent":"@name"}]}',
        `suggestedAgent MUST be one of: ${agents}`,
        '',
        `User request: ${req.userRequest}`,
        skillBlock,
      ].join('\n');
      try {
        const raw = await runClaude(prompt, COORDINATOR_SYSTEM, model);
        const parsed = parseJsonObject(raw);
        const tasks = normalizeTasks(parsed.tasks, workerNames);
        return { tasks };
      } catch {
        return fallbackDecompose(req.userRequest, workerNames);
      }
    },

    async review(task: TaskNode): Promise<ReviewDecision> {
      const content = artifactToText(task.artifact);
      const prompt = [
        'Review the worker artifact. Return JSON:',
        '{"decision":"approved"} or {"decision":"rejected","feedback":"..."}',
        '',
        `Task goal: ${task.goal}`,
        '',
        `Artifact:\n${content.slice(0, 8000)}`,
      ].join('\n');
      try {
        const raw = await runClaude(prompt, COORDINATOR_SYSTEM, model);
        const parsed = parseJsonObject(raw);
        if (parsed.decision === 'rejected') {
          const feedback =
            typeof parsed.feedback === 'string' && parsed.feedback.length > 0
              ? parsed.feedback
              : 'Coordinator rejected the artifact.';
          return { kind: 'rejected', feedback };
        }
        return { kind: 'approved' };
      } catch {
        return { kind: 'approved' };
      }
    },

    async finalize(session: SwarmSession): Promise<DeliveryBundle> {
      const parts = session.tasks
        .map((t) => artifactToText(t.artifact))
        .filter((s) => s.length > 0);
      const prompt = [
        'Summarize the delivered work for the user in concise Markdown.',
        'Return JSON: {"summary":"..."}',
        '',
        `Original request: ${session.userRequest}`,
        '',
        'Task outputs:',
        parts.join('\n---\n').slice(0, 12000),
      ].join('\n');
      try {
        const raw = await runClaude(prompt, COORDINATOR_SYSTEM, model);
        const parsed = parseJsonObject(raw);
        const summary =
          typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
            ? parsed.summary.trim()
            : parts.join('\n\n').trim() || '（无产物）';
        return {
          sessionId: session.id,
          summary,
          artifacts: session.tasks
            .map((t) => t.artifact)
            .filter((a): a is Artifact => a !== undefined),
          deliveredAt: Date.now(),
        };
      } catch {
        return {
          sessionId: session.id,
          summary: parts.join('\n\n').trim() || '（无产物）',
          artifacts: session.tasks
            .map((t) => t.artifact)
            .filter((a): a is Artifact => a !== undefined),
          deliveredAt: Date.now(),
        };
      }
    },
  };
}

async function runClaude(
  prompt: string,
  systemPrompt: string,
  model?: string,
): Promise<string> {
  const result = await runCli({
    id: 'claude',
    prompt,
    systemPrompt,
    model,
    onChunk: () => {},
  });
  if (result.exitCode !== 0) {
    throw new Error(result.stderr.slice(0, 400) || `exit ${result.exitCode}`);
  }
  return result.stdout.trim();
}

function parseJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const direct = tryParse(trimmed);
  if (direct !== null) return direct;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence?.[1] !== undefined) {
    const inner = tryParse(fence[1].trim());
    if (inner !== null) return inner;
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = tryParse(trimmed.slice(start, end + 1));
    if (slice !== null) return slice;
  }
  throw new Error('no JSON object in coordinator response');
}

function tryParse(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(s) as unknown;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      return v as Record<string, unknown>;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function normalizeTasks(
  raw: unknown,
  workerNames: readonly AgentName[],
): readonly TaskTemplate[] {
  if (!Array.isArray(raw)) return [];
  const fallbackAgent = workerNames[0] ?? '@worker';
  const out: TaskTemplate[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const goal = typeof rec.goal === 'string' ? rec.goal.trim() : '';
    if (goal.length === 0) continue;
    let suggestedAgent =
      typeof rec.suggestedAgent === 'string' ? rec.suggestedAgent.trim() : fallbackAgent;
    if (!workerNames.includes(suggestedAgent)) suggestedAgent = fallbackAgent;
    out.push({
      goal,
      input: rec.input ?? null,
      suggestedAgent,
    });
  }
  return out;
}

function fallbackDecompose(
  userRequest: string,
  workerNames: readonly AgentName[],
): DecompositionResult {
  if (workerNames.length === 0) return { tasks: [] };
  return {
    tasks: [
      {
        goal: userRequest,
        input: null,
        suggestedAgent: workerNames[0]!,
      },
    ],
  };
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
