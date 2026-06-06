/**
 * E2E: walk the Multica-aligned page matrix in the web shell.
 *
 * Validates: R10 — every sidebar route mounts its `data-testid` surface.
 */

import { test, expect } from '@playwright/test';

const SIDEBAR_ROUTES: ReadonlyArray<{ nav: string; view: string }> = [
  { nav: 'nav-new', view: 'new-session-view' },
  { nav: 'nav-dashboard', view: 'dashboard-view' },
  { nav: 'nav-inbox', view: 'inbox-view' },
  { nav: 'nav-my-issues', view: 'my-issues-view' },
  { nav: 'nav-issues', view: 'issues-board-view' },
  { nav: 'nav-projects', view: 'projects-view' },
  { nav: 'nav-autopilot', view: 'autopilot-view' },
  { nav: 'nav-skills', view: 'skills-view' },
  { nav: 'nav-runtimes', view: 'runtimes-view' },
  { nav: 'nav-agents', view: 'agents-view' },
  { nav: 'nav-squads', view: 'squads-view' },
  { nav: 'nav-settings', view: 'settings-view' },
];

test.describe('Multica page matrix', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
  });

  for (const { nav, view } of SIDEBAR_ROUTES) {
    test(`navigates ${nav} → ${view}`, async ({ page }) => {
      await page.getByTestId(nav).click();
      await expect(page.getByTestId(view)).toBeVisible();
    });
  }

  test('creates a session from new → inbox detail', async ({ page }) => {
    await page.getByTestId('nav-new').click();
    await page.getByTestId('new-session-input').fill('E2E smoke: verify session flow');
    await page.getByTestId('new-session-submit').click();
    await expect(page.getByTestId('session-detail-view')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('mention-channel')).toBeVisible();
  });

  test('opens issue board and creates a work item', async ({ page }) => {
    await page.getByTestId('nav-issues').click();
    await expect(page.getByTestId('issues-board-view')).toBeVisible();
    const title = `E2E issue ${Date.now()}`;
    await page.getByTestId('new-work-item-input').fill(title);
    await page.getByTestId('new-work-item-submit').click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10_000 });
  });
});
