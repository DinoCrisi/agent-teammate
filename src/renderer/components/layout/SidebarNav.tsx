/**
 * Second-column nav (paperclip-style), driven by Multica page matrix.
 */

import {
  BookOpen,
  Sparkles,
  FilePlus,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  LayoutPanelLeft,
  ListTodo,
  Search,
  Server,
  Settings,
  Timer,
  UserCircle,
  Users,
  Plus as PlusIcon,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  navTestId,
  SIDEBAR_PAGES,
  type NavId,
} from '../../navigation/page-matrix';
import { cn } from '../../lib/utils';
import { cliPlatformLabel } from '../../lib/agent-cli';
import { Badge } from '../ui/badge';
import { PlatformDot } from '../TaskCard';

export type { NavId };

const NAV_ICONS: Record<NavId, LucideIcon> = {
  new: FilePlus,
  dashboard: LayoutDashboard,
  assistant: Sparkles,
  workspace: LayoutPanelLeft,
  inbox: Inbox,
  'my-issues': ListTodo,
  issues: LayoutGrid,
  projects: FolderKanban,
  autopilot: Timer,
  skills: BookOpen,
  runtimes: Server,
  agents: UserCircle,
  squads: Users,
  settings: Settings,
};

export interface SidebarNavProps {
  readonly current: NavId;
  readonly onSelect: (id: NavId) => void;
  readonly liveSessions: number;
  readonly agents: ReadonlyArray<{
    name: string;
    platform?: string;
    live?: boolean;
    cli?: boolean;
  }>;
  readonly chatAgentName?: string | null;
  readonly onAgentChat?: (name: string) => void;
}

export function SidebarNav(props: SidebarNavProps): JSX.Element {
  const { current, onSelect, liveSessions, agents, chatAgentName, onAgentChat } = props;

  const primary = SIDEBAR_PAGES.filter((p) => p.section === 'primary');
  const work = SIDEBAR_PAGES.filter((p) => p.section === 'work');
  const platform = SIDEBAR_PAGES.filter((p) => p.section === 'platform');
  const system = SIDEBAR_PAGES.filter((p) => p.section === 'system');

  return (
    <nav
      className="asf-shell-chrome flex h-full w-[220px] shrink-0 flex-col gap-1 border-r text-sm"
      data-testid="sidebar-nav"
    >
      <div className="flex items-center justify-between px-3 pt-3">
        <span className="text-[15px] font-semibold tracking-tight text-foreground">协作工作室</span>
        <button
          type="button"
          className="grid h-7 w-7 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="搜索"
        >
          <Search className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="px-2 pt-2">
        {primary.map((page) => {
          const Icon = NAV_ICONS[page.id];
          return (
            <NavItem
              key={page.id}
              testId={navTestId(page.id)}
              icon={<Icon className="h-3.5 w-3.5" />}
              label={page.sidebarLabel ?? page.title}
              active={current === page.id}
              onClick={() => onSelect(page.id)}
              right={
                page.id === 'dashboard' && liveSessions > 0 ? (
                  <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                    {liveSessions} live
                  </Badge>
                ) : undefined
              }
            />
          );
        })}
      </div>

      <Section label="工作">
        {work.map((page) => {
          const Icon = NAV_ICONS[page.id];
          return (
            <NavItem
              key={page.id}
              testId={navTestId(page.id)}
              icon={<Icon className="h-3.5 w-3.5" />}
              label={page.sidebarLabel ?? page.title}
              active={current === page.id}
              onClick={() => onSelect(page.id)}
            />
          );
        })}
      </Section>

      <Section label="平台">
        {platform.map((page) => {
          const Icon = NAV_ICONS[page.id];
          return (
            <NavItem
              key={page.id}
              testId={navTestId(page.id)}
              icon={<Icon className="h-3.5 w-3.5" />}
              label={page.sidebarLabel ?? page.title}
              active={current === page.id}
              onClick={() => onSelect(page.id)}
            />
          );
        })}
      </Section>

      <div className="px-2">
        {system.map((page) => {
          const Icon = NAV_ICONS[page.id];
          return (
            <NavItem
              key={page.id}
              testId={navTestId(page.id)}
              icon={<Icon className="h-3.5 w-3.5" />}
              label={page.sidebarLabel ?? page.title}
              active={current === page.id}
              onClick={() => onSelect(page.id)}
            />
          );
        })}
      </div>

      <Section label="智能体" right={<PlusIcon className="h-3 w-3 text-muted-foreground" />}>
        {agents.length === 0 ? (
          <div className="px-3 pb-1 text-[11px] text-muted-foreground">尚未配置</div>
        ) : (
          groupAgentsByPlatform(agents).map((group) => (
            <div key={group.platformKey} className="mb-1">
              {group.platformKey !== '__other__' && (
                <div className="px-3 pb-0.5 pt-1 text-[10px] font-medium text-muted-foreground">
                  {group.label}
                </div>
              )}
              {group.agents.map((a) => (
                <NavItem
                  key={a.name}
                  testId={`sidebar-agent-${a.name.replace(/^@/, '')}`}
                  icon={<PlatformDot platform={a.platform} className="h-2 w-2" />}
                  label={a.name}
                  active={chatAgentName === a.name}
                  onClick={onAgentChat !== undefined ? () => onAgentChat(a.name) : undefined}
                  title={a.cli === true ? `与 ${a.name} 聊天` : undefined}
                  right={
                    a.live === true ? (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        live
                      </Badge>
                    ) : undefined
                  }
                />
              ))}
            </div>
          ))
        )}
      </Section>

      <div className="flex-1" />
    </nav>
  );
}

function NavItem(props: {
  readonly testId?: string;
  readonly icon?: React.ReactNode;
  readonly label: string;
  readonly active?: boolean;
  readonly onClick?: () => void;
  readonly title?: string;
  readonly right?: React.ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={props.onClick}
      data-testid={props.testId}
      title={props.title}
      className={cn(
        'group flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px]',
        'transition-colors duration-200',
        props.active
          ? 'hermes-pet-tab-active shadow-sm'
          : 'text-muted-foreground hover:bg-white/45 hover:text-foreground',
      )}
    >
      {props.icon}
      <span className="flex-1 truncate">{props.label}</span>
      {props.right}
    </button>
  );
}

function Section(props: {
  readonly label: string;
  readonly right?: React.ReactNode;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between px-3 pb-1.5">
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
          {props.label}
        </span>
        <span className="text-muted-foreground">{props.right}</span>
      </div>
      <div className="px-2">{props.children}</div>
    </div>
  );
}

function groupAgentsByPlatform(
  agents: ReadonlyArray<{
    name: string;
    platform?: string;
    live?: boolean;
    cli?: boolean;
  }>,
): Array<{ platformKey: string; label: string; agents: typeof agents }> {
  const order: string[] = [];
  const map = new Map<string, Array<(typeof agents)[number]>>();
  for (const agent of agents) {
    const key =
      agent.platform !== undefined && agent.platform.length > 0
        ? agent.platform
        : '__other__';
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(agent);
  }
  return order.map((platformKey) => ({
    platformKey,
    label:
      platformKey === '__other__'
        ? '其它'
        : cliPlatformLabel(platformKey),
    agents: map.get(platformKey)!,
  }));
}
