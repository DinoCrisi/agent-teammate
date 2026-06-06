/**
 * Multica-aligned page matrix for ASF desktop shell.
 *
 * Maps each navigable surface to a Multica route, sidebar label, and
 * stable `data-testid` for E2E. Detail routes (issue/session) are
 * overlay states driven by selection, not separate NavIds.
 *
 * Validates: R10 Multica 完整页面矩阵
 */

export type NavId =
  | 'new'
  | 'dashboard'
  | 'assistant'
  | 'workspace'
  | 'inbox'
  | 'my-issues'
  | 'issues'
  | 'projects'
  | 'autopilot'
  | 'skills'
  | 'runtimes'
  | 'agents'
  | 'squads'
  | 'settings';

export type DetailRouteId = 'issue-detail' | 'session-detail';

export interface PageDefinition {
  readonly id: NavId | DetailRouteId;
  /** Corresponding Multica workspace route segment. */
  readonly multicaRoute: string;
  readonly title: string;
  readonly testId: string;
  /** Shown in the primary sidebar nav. */
  readonly inSidebar: boolean;
  readonly sidebarLabel?: string;
  readonly section?: 'primary' | 'work' | 'platform' | 'system';
}

/** Full matrix — list + detail surfaces. */
export const PAGE_MATRIX: readonly PageDefinition[] = [
  {
    id: 'dashboard',
    multicaRoute: 'usage',
    title: '仪表盘',
    testId: 'dashboard-view',
    inSidebar: true,
    sidebarLabel: '仪表盘',
    section: 'primary',
  },
  {
    id: 'assistant',
    multicaRoute: 'assistant',
    title: '助手对话',
    testId: 'assistant-threads-view',
    inSidebar: true,
    sidebarLabel: '助手对话',
    section: 'primary',
  },
  {
    id: 'workspace',
    multicaRoute: 'workspace',
    title: '工作区',
    testId: 'workspace-view',
    inSidebar: true,
    sidebarLabel: '工作区',
    section: 'primary',
  },
  {
    id: 'inbox',
    multicaRoute: 'inbox',
    title: '收件箱',
    testId: 'inbox-view',
    inSidebar: true,
    sidebarLabel: '收件箱',
    section: 'primary',
  },
  {
    id: 'new',
    multicaRoute: 'new',
    title: '新建会话',
    testId: 'new-session-view',
    inSidebar: true,
    sidebarLabel: '新建会话',
    section: 'primary',
  },
  {
    id: 'my-issues',
    multicaRoute: 'my-issues',
    title: 'My Issues',
    testId: 'my-issues-view',
    inSidebar: true,
    sidebarLabel: 'My Issues',
    section: 'work',
  },
  {
    id: 'issues',
    multicaRoute: 'issues',
    title: 'Issues',
    testId: 'issues-board-view',
    inSidebar: true,
    sidebarLabel: 'Issues',
    section: 'work',
  },
  {
    id: 'projects',
    multicaRoute: 'projects',
    title: 'Projects',
    testId: 'projects-view',
    inSidebar: true,
    sidebarLabel: 'Projects',
    section: 'work',
  },
  {
    id: 'autopilot',
    multicaRoute: 'autopilots',
    title: 'Autopilot',
    testId: 'autopilot-view',
    inSidebar: true,
    sidebarLabel: 'Autopilot',
    section: 'work',
  },
  {
    id: 'skills',
    multicaRoute: 'skills',
    title: 'Skill Store',
    testId: 'skills-view',
    inSidebar: true,
    sidebarLabel: 'Skills',
    section: 'platform',
  },
  {
    id: 'runtimes',
    multicaRoute: 'runtimes',
    title: 'Runtimes',
    testId: 'runtimes-view',
    inSidebar: true,
    sidebarLabel: 'Runtimes',
    section: 'platform',
  },
  {
    id: 'agents',
    multicaRoute: 'agents',
    title: 'Agents',
    testId: 'agents-view',
    inSidebar: true,
    sidebarLabel: 'Agents',
    section: 'platform',
  },
  {
    id: 'squads',
    multicaRoute: 'squads',
    title: 'Squads',
    testId: 'squads-view',
    inSidebar: true,
    sidebarLabel: 'Squads',
    section: 'platform',
  },
  {
    id: 'settings',
    multicaRoute: 'settings',
    title: '设置',
    testId: 'settings-view',
    inSidebar: true,
    sidebarLabel: '设置',
    section: 'system',
  },
  {
    id: 'issue-detail',
    multicaRoute: 'issues/:id',
    title: 'Issue 详情',
    testId: 'issue-detail-view',
    inSidebar: false,
  },
  {
    id: 'session-detail',
    multicaRoute: 'inbox/:sessionId',
    title: '会话详情',
    testId: 'session-detail-view',
    inSidebar: false,
  },
] as const;

export const SIDEBAR_PAGES = PAGE_MATRIX.filter(
  (p): p is PageDefinition & { id: NavId } => p.inSidebar,
);

export const NAV_TITLES: Record<NavId, string> = Object.fromEntries(
  SIDEBAR_PAGES.map((p) => [p.id, p.title]),
) as Record<NavId, string>;

export function navTestId(id: NavId): string {
  return `nav-${id}`;
}

export function pageByNavId(id: NavId): PageDefinition | undefined {
  return PAGE_MATRIX.find((p) => p.id === id);
}

export function pageTestId(id: NavId): string {
  return pageByNavId(id)?.testId ?? `${id}-view`;
}
