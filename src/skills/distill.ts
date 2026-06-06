/**
 * Skill distillation — turn a delivered Swarm Session into a reusable
 * Skill folder.
 *
 * Behaviour:
 *
 *   - Skill `id` defaults to `session-<sessionId>`. Callers may override
 *     with `options.skillId` when they need a stable, human-readable
 *     name (e.g. `pdf-form-filler`).
 *   - The resulting `SKILL.md` carries:
 *       - `name`        — `options.name`, or a generated default
 *                         derived from the user request
 *       - `description` — `options.description`, or a single-line
 *                         summary of the user request
 *       - body          — Markdown that includes the original request,
 *                         per-task goals, and the delivery summary
 *   - Per-task artifact logs are written as bundled files under
 *     `artifacts/<task-id>.log` so future runs can reference them via
 *     `SkillEngine.readBundledFile` without bloating the index.
 *
 * Distillation is invoked once and only once per `delivered` session
 * (see Property 25 / Requirement 9.1) — the orchestration finalize
 * hook in `engine.ts` enforces that contract.
 *
 * Validates: Requirements 9.1, 9.2
 */

import type {
  SkillFrontmatter,
  SkillId,
  SkillManifest,
  SwarmSession,
} from '../shared/types';
import type { SkillFsPort } from './fs-port';
import { SkillLoadError } from './errors';
import { printSkillMarkdown } from './frontmatter';

const SKILL_MD_FILENAME = 'SKILL.md';
const ARTIFACTS_DIR = 'artifacts';

export interface DistillOptions {
  /** Override the auto-generated skill id (folder name). */
  readonly skillId?: SkillId;
  /** Override the frontmatter `name`. */
  readonly name?: string;
  /** Override the frontmatter `description`. */
  readonly description?: string;
  /** Extra frontmatter keys merged into the output. */
  readonly extraFrontmatter?: Readonly<Record<string, unknown>>;
}

export interface DistillRequest {
  readonly session: SwarmSession;
  /** Root directory under which the new skill folder will be created. */
  readonly targetRootDir: string;
  readonly fs: SkillFsPort;
  readonly options?: DistillOptions;
}

/**
 * Distil `request.session` into a new skill folder under
 * `request.targetRootDir`. Returns the resulting in-memory manifest.
 *
 * The session must be delivered. Calling `distill` on a non-delivered
 * session is a programming error.
 */
export async function distill(request: DistillRequest): Promise<SkillManifest> {
  const { session, targetRootDir, fs } = request;
  const options = request.options ?? {};
  if (session.status !== 'delivered') {
    throw new SkillLoadError(
      `cannot distill a non-delivered session (status=${session.status})`,
      targetRootDir,
    );
  }

  const id: SkillId = options.skillId ?? defaultSkillId(session.id);
  const folderPath = fs.join(targetRootDir, id);

  const frontmatter = buildFrontmatter(session, options);
  const body = buildBody(session);

  const skillMd = printSkillMarkdown(frontmatter, body);
  await fs.writeTextFile(fs.join(folderPath, SKILL_MD_FILENAME), skillMd);

  const bundledFiles: string[] = [];
  for (const task of session.tasks) {
    if (task.artifact === undefined) continue;
    const relPath = `${ARTIFACTS_DIR}/${task.id}.log`;
    const log = task.artifact.log ?? '';
    await fs.writeTextFile(fs.join(folderPath, relPath), log);
    bundledFiles.push(relPath);
  }
  bundledFiles.sort();

  return {
    id,
    folderPath,
    frontmatter,
    body,
    bundledFiles,
  };
}

function defaultSkillId(sessionId: string): SkillId {
  // Strip path-unsafe characters and clamp length so the folder name
  // stays sane even if the session id is unusual.
  const safe = sessionId.replace(/[^A-Za-z0-9_\-]/g, '-').slice(0, 64);
  return `session-${safe || 'unknown'}`;
}

function buildFrontmatter(
  session: SwarmSession,
  options: DistillOptions,
): SkillFrontmatter {
  const name = (options.name ?? deriveName(session)).trim();
  const description = (options.description ?? deriveDescription(session)).trim();
  if (name.length === 0) {
    throw new SkillLoadError(
      'distilled skill name must be non-empty',
      session.id,
    );
  }
  if (description.length === 0) {
    throw new SkillLoadError(
      'distilled skill description must be non-empty',
      session.id,
    );
  }
  const fm: SkillFrontmatter = { name, description };
  if (options.extraFrontmatter !== undefined) {
    for (const [k, v] of Object.entries(options.extraFrontmatter)) {
      if (k === 'name' || k === 'description') continue;
      fm[k] = v;
    }
  }
  return fm;
}

function deriveName(session: SwarmSession): string {
  const firstLine = session.userRequest.split('\n')[0] ?? '';
  const trimmed = firstLine.trim();
  if (trimmed.length === 0) return `session-${session.id}`;
  // Take up to 8 words, replace whitespace with single dashes.
  const words = trimmed.split(/\s+/).slice(0, 8).join('-');
  return words.toLowerCase().replace(/[^a-z0-9_\-]/g, '').slice(0, 48) || `session-${session.id}`;
}

function deriveDescription(session: SwarmSession): string {
  const firstLine = session.userRequest.split('\n')[0] ?? '';
  const trimmed = firstLine.trim();
  if (trimmed.length === 0) return `Distilled from session ${session.id}`;
  return trimmed.slice(0, 200);
}

function buildBody(session: SwarmSession): string {
  const lines: string[] = [];
  lines.push(`# Distilled from session ${session.id}`);
  lines.push('');
  lines.push('## Original request');
  lines.push('');
  lines.push(session.userRequest);
  lines.push('');
  lines.push('## Decomposition');
  lines.push('');
  for (const task of session.tasks) {
    lines.push(`- **${task.id}** — ${task.goal} (suggested: ${task.suggestedAgent})`);
  }
  if (session.delivery !== undefined) {
    lines.push('');
    lines.push('## Delivery summary');
    lines.push('');
    lines.push(session.delivery.summary);
  }
  return lines.join('\n');
}
