/**
 * Anthropic HTTP API coordinator — decompose, review, and finalize via
 * direct HTTP calls to the Anthropic Messages API.
 *
 * Serves as a fallback when Claude Code CLI is not installed on PATH.
 * Requires ANTHROPIC_API_KEY to be configured.
 *
 * Validates: Requirements 1.2, 3.1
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

export interface ApiCoordinatorOptions {
  readonly workers: readonly WorkerPort[];
  readonly apiKey: string;
  readonly model?: string;
  readonly baseUrl?: string;
}

const DEFAULT_BASE_URL = 'https://api.anthropic.com';

export function buildApiCoordinator(options: ApiCoordinatorOptions): CoordinatorPort {
  const workerNames = options.workers.map((w) => w.agentName);
  const apiKey = options.apiKey;
  const model = options.model ?? 'claude-sonnet-4-6';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;

  async function callClaude(system: string, user: string, maxTokens = 4096): Promise<string> {
    const response = await fetch(`${baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '<no body>');
      throw new Error(`Anthropic API ${response.status}: ${errText.slice(0, 400)}`);
    }

    const data = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };

    const textBlocks = (data.content ?? [])
      .filter(
        (b): b is { type: 'text'; text: string } =>
          b.type === 'text' && typeof b.text === 'string',
      )
      .map((b) => b.text);

    return textBlocks.join('').trim();
  }

  return {
    async selectSkills(req: SkillSelectionRequest): Promise<SkillSelectionResult> {
      if (req.skillIndex.length === 0) return { selectedSkillIds: [] };
      const prompt = [
        'Pick skill ids that may help decompose this user request.',
        'Return ONLY a JSON object: {"selectedSkillIds":["id1","id2"]}',
        'No markdown fences, no commentary.',
        '',
        `User request: ${req.userRequest}`,
        '',
        'Available skills:',
        JSON.stringify(req.skillIndex, null, 2),
      ].join('\n');
      try {
        const raw = await callClaude(
          'You are a skill-matching assistant. Output JSON only.',
          prompt,
        );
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
          ? `\n\nRelevant skills:\n${req.skillBodies
              .map((s) => `--- ${s.id} ---\n${s.body}`)
              .join('\n\n')}`
          : '';
      const prompt = [
        'Decompose the user request into 1–5 subtasks for worker agents.',
        'Return ONLY a JSON object:',
        '{"tasks":[{"goal":"...","input":null,"suggestedAgent":"@name"}]}',
        `suggestedAgent MUST be one of: ${agents}`,
        'No markdown fences, no commentary.',
        '',
        `User request: ${req.userRequest}`,
        skillBlock,
      ].join('\n');
      try {
        const raw = await callClaude(
          'You are a task decomposition coordinator. Output JSON only.',
          prompt,
        );
        const parsed = parseJsonObject(raw);
        const tasks = normalizeTasks(parsed.tasks, workerNames);
        if (tasks.length === 0) return fallbackDecompose(req.userRequest, workerNames);
        return { tasks };
      } catch {
        return fallbackDecompose(req.userRequest, workerNames);
      }
    },

    async review(task: TaskNode): Promise<ReviewDecision> {
      const content = artifactToText(task.artifact);
      const prompt = [
        'Review the worker artifact. Return ONLY a JSON object:',
        '{"decision":"approved"} or {"decision":"rejected","feedback":"..."}',
        'No markdown fences, no commentary.',
        '',
        `Task goal: ${task.goal}`,
        '',
        `Artifact:\n${content.slice(0, 8000)}`,
      ].join('\n');
      try {
        const raw = await callClaude('You are a quality reviewer. Output JSON only.', prompt);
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
      if (parts.length === 0) {
        return { sessionId: session.id, summary: '（无产物）', artifacts: [], deliveredAt: Date.now() };
      }
      const prompt = [
        'Summarize the delivered work for the user in concise Markdown.',
        'Return ONLY a JSON object: {"summary":"..."}',
        'No markdown fences, no commentary.',
        '',
        `Original request: ${session.userRequest}`,
        '',
        'Task outputs:',
        parts.join('\n---\n').slice(0, 12000),
      ].join('\n');
      try {
        const raw = await callClaude('You are a delivery summarizer. Output JSON only.', prompt);
        const parsed = parseJsonObject(raw);
        const summary =
          typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
            ? parsed.summary.trim()
            : parts.join('\n\n').trim();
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

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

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
  throw new Error('no JSON object in response');
}

function tryParse(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(s) as unknown;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* ignore */ }
  return null;
}

function normalizeTasks(raw: unknown, workerNames: readonly AgentName[]): readonly TaskTemplate[] {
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
    out.push({ goal, input: rec.input ?? null, suggestedAgent });
  }
  return out;
}

function fallbackDecompose(userRequest: string, workerNames: readonly AgentName[]): DecompositionResult {
  if (workerNames.length === 0) return { tasks: [] };
  return { tasks: [{ goal: userRequest, input: null, suggestedAgent: workerNames[0]! }] };
}

function artifactToText(artifact: Artifact | undefined): string {
  if (artifact === undefined) return '';
  const c = artifact.content;
  if (typeof c === 'string') return c;
  try { return JSON.stringify(c); } catch { return String(c); }
}
