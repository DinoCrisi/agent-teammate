/**
 * Generic adapter-based coordinator — uses ANY {@link AgentAdapter} for
 * decomposition, review, and finalization. Vendor-agnostic by design.
 *
 * Instead of hardcoding Claude/Anthropic, pass in any adapter that
 * implements {@link AgentAdapter}:
 *   - claude-code.ts  → Anthropic API
 *   - codex.ts        → OpenAI API
 *   - hermes.ts       → Groq / any OpenAI-compatible API
 *   - openclaw.ts     → OpenClaw API
 *
 * Usage:
 *   const adapter = createCodexAdapter({ apiKey, baseUrl: 'https://api.openai.com' });
 *   const coordinator = buildAdapterCoordinator({ adapter, workers });
 */

import type { AgentAdapter, AgentInput } from '../adapters/types';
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

export interface AdapterCoordinatorOptions {
  readonly adapter: AgentAdapter;
  readonly workers: readonly WorkerPort[];
  readonly sessionId?: string;
}

export function buildAdapterCoordinator(options: AdapterCoordinatorOptions): CoordinatorPort {
  const { adapter, workers } = options;
  const workerNames = workers.map((w) => w.agentName);

  async function ask(systemPrompt: string, userPrompt: string): Promise<string> {
    const input: AgentInput = {
      sessionId: options.sessionId ?? 'coordinator',
      taskId: `coord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      prompt: userPrompt,
      context: [{ kind: 'system', text: systemPrompt }],
    };

    await adapter.sendMessage(input);

    const parts: string[] = [];
    for await (const out of adapter.receiveResponse()) {
      if (out.kind === 'text_delta') {
        parts.push(out.text);
      } else if (out.kind === 'artifact' && parts.length === 0) {
        const c = out.artifact.content;
        return typeof c === 'string' ? c : JSON.stringify(c);
      }
    }
    return parts.join('').trim();
  }

  return {
    async selectSkills(req: SkillSelectionRequest): Promise<SkillSelectionResult> {
      if (req.skillIndex.length === 0) return { selectedSkillIds: [] };
      const prompt = [
        'Pick skill ids that may help decompose this user request.',
        'Return ONLY a JSON object: {"selectedSkillIds":["id1","id2"]}',
        '',
        `User request: ${req.userRequest}`,
        '',
        'Available skills:',
        JSON.stringify(req.skillIndex, null, 2),
      ].join('\n');
      try {
        const raw = await ask('You are a skill-matching assistant. Output JSON only.', prompt);
        const parsed = parseObj(raw);
        const ids = parsed.selectedSkillIds;
        if (!Array.isArray(ids)) return { selectedSkillIds: [] };
        const valid = new Set(req.skillIndex.map((e) => e.id));
        return { selectedSkillIds: ids.filter((id): id is SkillId => typeof id === 'string' && valid.has(id)) };
      } catch {
        return { selectedSkillIds: [] };
      }
    },

    async decompose(req: DecompositionRequest): Promise<DecompositionResult> {
      const agents = workerNames.length > 0 ? workerNames.join(', ') : '@worker';
      const skillBlock = req.skillBodies.length > 0
        ? `\n\nRelevant skills:\n${req.skillBodies.map((s) => `--- ${s.id} ---\n${s.body}`).join('\n\n')}`
        : '';
      const prompt = [
        'Decompose the user request into 1–5 subtasks for worker agents.',
        'Return ONLY a JSON object:',
        '{"tasks":[{"goal":"...","input":null,"suggestedAgent":"@name"}]}',
        `suggestedAgent MUST be one of: ${agents}`,
        '',
        `User request: ${req.userRequest}`,
        skillBlock,
      ].join('\n');
      try {
        const raw = await ask('You are a task decomposition coordinator. Output JSON only.', prompt);
        const parsed = parseObj(raw);
        const tasks = normalizeTasks(parsed.tasks, workerNames);
        return tasks.length > 0 ? { tasks } : fallbackDecompose(req.userRequest, workerNames);
      } catch {
        return fallbackDecompose(req.userRequest, workerNames);
      }
    },

    async review(task: TaskNode): Promise<ReviewDecision> {
      const content = artifactToText(task.artifact);
      const prompt = [
        'Review the worker artifact. Return ONLY a JSON object:',
        '{"decision":"approved"} or {"decision":"rejected","feedback":"..."}',
        '',
        `Task goal: ${task.goal}`,
        '',
        `Artifact:\n${content.slice(0, 8000)}`,
      ].join('\n');
      try {
        const raw = await ask('You are a quality reviewer. Output JSON only.', prompt);
        const parsed = parseObj(raw);
        if (parsed.decision === 'rejected') {
          return {
            kind: 'rejected',
            feedback: typeof parsed.feedback === 'string' && parsed.feedback.length > 0
              ? parsed.feedback : 'Coordinator rejected the artifact.',
          };
        }
        return { kind: 'approved' };
      } catch {
        return { kind: 'approved' };
      }
    },

    async finalize(session: SwarmSession): Promise<DeliveryBundle> {
      const parts = session.tasks.map((t) => artifactToText(t.artifact)).filter((s) => s.length > 0);
      if (parts.length === 0) {
        return { sessionId: session.id, summary: '（无产物）', artifacts: [], deliveredAt: Date.now() };
      }
      const prompt = [
        'Summarize the delivered work for the user in concise Markdown.',
        'Return ONLY a JSON object: {"summary":"..."}',
        '',
        `Original request: ${session.userRequest}`,
        '',
        'Task outputs:',
        parts.join('\n---\n').slice(0, 12000),
      ].join('\n');
      try {
        const raw = await ask('You are a delivery summarizer. Output JSON only.', prompt);
        const parsed = parseObj(raw);
        const summary = typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
          ? parsed.summary.trim() : parts.join('\n\n').trim();
        return {
          sessionId: session.id, summary,
          artifacts: session.tasks.map((t) => t.artifact).filter((a): a is Artifact => a !== undefined),
          deliveredAt: Date.now(),
        };
      } catch {
        return {
          sessionId: session.id, summary: parts.join('\n\n').trim() || '（无产物）',
          artifacts: session.tasks.map((t) => t.artifact).filter((a): a is Artifact => a !== undefined),
          deliveredAt: Date.now(),
        };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseObj(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence?.[1]) { const inner = tryParse(fence[1].trim()); if (inner) return inner; }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) { const slice = tryParse(trimmed.slice(start, end + 1)); if (slice) return slice; }
  throw new Error('no JSON object in response');
}

function tryParse(s: string): Record<string, unknown> | null {
  try { const v = JSON.parse(s) as unknown; if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>; } catch { /* */ }
  return null;
}

function normalizeTasks(raw: unknown, workerNames: readonly AgentName[]): readonly TaskTemplate[] {
  if (!Array.isArray(raw)) return [];
  const fb = workerNames[0] ?? '@worker';
  const out: TaskTemplate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const goal = typeof r.goal === 'string' ? r.goal.trim() : '';
    if (!goal) continue;
    let sa = typeof r.suggestedAgent === 'string' ? r.suggestedAgent.trim() : fb;
    if (!workerNames.includes(sa)) sa = fb;
    out.push({ goal, input: r.input ?? null, suggestedAgent: sa });
  }
  return out;
}

function fallbackDecompose(userRequest: string, workerNames: readonly AgentName[]): DecompositionResult {
  if (workerNames.length === 0) return { tasks: [] };
  return { tasks: [{ goal: userRequest, input: null, suggestedAgent: workerNames[0]! }] };
}

function artifactToText(a: Artifact | undefined): string {
  if (!a) return '';
  return typeof a.content === 'string' ? a.content : JSON.stringify(a.content);
}
