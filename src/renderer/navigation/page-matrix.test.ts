import { describe, expect, it } from 'vitest';
import {
  NAV_TITLES,
  PAGE_MATRIX,
  SIDEBAR_PAGES,
  type NavId,
} from './page-matrix';

const MULTICA_CORE_ROUTES = [
  'usage',
  'inbox',
  'my-issues',
  'issues',
  'projects',
  'autopilots',
  'skills',
  'runtimes',
  'agents',
  'squads',
  'settings',
] as const;

describe('page-matrix', () => {
  it('covers all Multica core workspace routes', () => {
    const covered = new Set(
      PAGE_MATRIX.map((p) => p.multicaRoute.replace(/\/:.*$/, '')),
    );
    for (const route of MULTICA_CORE_ROUTES) {
      expect(covered.has(route)).toBe(true);
    }
  });

  it('assigns unique test ids', () => {
    const ids = PAGE_MATRIX.map((p) => p.testId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has a title for every sidebar nav id', () => {
    for (const page of SIDEBAR_PAGES) {
      expect(NAV_TITLES[page.id as NavId]).toBe(page.title);
    }
  });
});
