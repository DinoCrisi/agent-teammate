/**
 * Property-style unit tests for skill vector search.
 */

import { describe, expect, it } from 'vitest';
import { findMatchingSkills } from './search';
import type { SkillIndexEntry } from '../shared/types';

const CATALOG: SkillIndexEntry[] = [
  {
    id: 'coordination',
    name: 'Task Coordination',
    description: 'Break down user requests and dispatch subtasks to workers.',
  },
  {
    id: 'code-review',
    name: 'Code Review',
    description: 'Review pull requests for bugs, style, and security issues.',
  },
  {
    id: 'deploy',
    name: 'Deploy Checklist',
    description: 'Run pre-flight checks before shipping to production.',
  },
];

describe('findMatchingSkills', () => {
  it('returns catalog order when query is empty', () => {
    const results = findMatchingSkills('', CATALOG);
    expect(results.map((r) => r.entry.id)).toEqual(CATALOG.map((e) => e.id));
    expect(results.every((r) => r.score === 1)).toBe(true);
  });

  it('ranks code review highest for review-related query', () => {
    const results = findMatchingSkills('review pull request security', CATALOG);
    expect(results[0]?.entry.id).toBe('code-review');
    expect(results[0]?.score).toBeGreaterThan(results[1]?.score ?? 0);
  });

  it('ranks deploy skill for production shipping query', () => {
    const results = findMatchingSkills('ship production deploy', CATALOG);
    expect(results[0]?.entry.id).toBe('deploy');
  });

  it('returns empty for unrelated gibberish with no token overlap', () => {
    const results = findMatchingSkills('xyzzy plugh qwerty', CATALOG);
    expect(results).toHaveLength(0);
  });
});
