/**
 * Browser-local skill catalog for the Skill Store UI.
 *
 * Persists distilled / bundled skills in localStorage. Seeds a small
 * demo catalog on first launch so vector search has something to rank.
 */

import type { SkillId, SkillIndexEntry } from '../../shared/types';

export interface StoredSkill {
  readonly id: SkillId;
  readonly name: string;
  readonly description: string;
  readonly body: string;
}

const STORAGE_KEY = 'asf-skill-catalog-v1';

const SEED_SKILLS: readonly StoredSkill[] = [
  {
    id: 'coordination',
    name: 'Task Coordination',
    description:
      'Break down complex user requests into parallel worker subtasks and track delivery.',
    body: `# Task Coordination

When the user describes a multi-step goal:

1. Identify independent subtasks that can run in parallel.
2. Assign each subtask to the worker whose persona matches the domain.
3. Collect artifacts and synthesize a single delivery bundle.`,
  },
  {
    id: 'code-review',
    name: 'Code Review',
    description:
      'Review diffs for correctness, regressions, security issues, and maintainability.',
    body: `# Code Review

Focus on behavioral changes first, then style.

- Verify edge cases and error paths.
- Flag silent failures and missing tests.
- Prefer minimal diffs that match existing conventions.`,
  },
  {
    id: 'deploy-checklist',
    name: 'Deploy Checklist',
    description:
      'Pre-flight verification before merging or shipping to production.',
    body: `# Deploy Checklist

Before landing:

- Run typecheck and tests.
- Confirm migrations are backward compatible.
- Verify health checks and rollback plan.`,
  },
];

function readStorage(): StoredSkill[] | null {
  const ls = globalThis.localStorage;
  if (ls === undefined) return null;
  const raw = ls.getItem(STORAGE_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSkill[];
    if (!Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStorage(skills: readonly StoredSkill[]): void {
  const ls = globalThis.localStorage;
  if (ls === undefined) return;
  ls.setItem(STORAGE_KEY, JSON.stringify(skills));
}

/** Load catalog from localStorage, seeding demo skills on first run. */
export function loadSkillCatalog(): StoredSkill[] {
  const existing = readStorage();
  if (existing !== null && existing.length > 0) return existing;
  const seeded = [...SEED_SKILLS];
  writeStorage(seeded);
  return seeded;
}

export function saveSkillCatalog(skills: readonly StoredSkill[]): void {
  writeStorage(skills);
}

/** Insert or replace a skill (e.g. after session distillation). */
export function upsertDistilledSkill(skill: StoredSkill): void {
  const catalog = loadSkillCatalog();
  const idx = catalog.findIndex((s) => s.id === skill.id);
  const next =
    idx >= 0
      ? catalog.map((s, i) => (i === idx ? skill : s))
      : [...catalog, skill];
  saveSkillCatalog(next);
}

export function toSkillIndexEntries(
  skills: readonly StoredSkill[],
): SkillIndexEntry[] {
  return skills.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
  }));
}

export function getStoredSkill(
  skills: readonly StoredSkill[],
  id: SkillId,
): StoredSkill | undefined {
  return skills.find((s) => s.id === id);
}
