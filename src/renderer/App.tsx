/**
 * `<App>` — root shell: paperclip-style [icon rail | sidebar nav | main].
 *
 * Validates: Requirements 1.1, 3.4, 4.1, 8.1, 11.1
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  CircleDot,
  Coins,
  CornerUpRight,
  Inbox,
  LayoutDashboard,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import type { ConfigStore } from '../configuration';
import type { MessageBus } from '../message-bus';
import type { OrchestrationEngine } from '../orchestration';
import type { PersistenceStore } from '../persistence/browser';
import { MentionChannel } from './components/MentionChannel';
import { ExecutionStream } from './components/ExecutionStream';
import { RuntimesView } from './views/RuntimesView';
import { IssuesBoardView } from './views/IssuesBoardView';
import { IssueDetailView } from './views/IssueDetailView';
import { AutopilotView } from './views/AutopilotView';
import { SkillStoreView } from './views/SkillStoreView';
import { SwarmCanvas } from '../visualization';
import { CliStatusBar } from './components/CliStatusBar';
import { StatusIsland } from './components/StatusIsland';
import { isDesktopBridgeAvailable, onDesktopOpenStudioNav } from './lib/desktop-bridge';
import { applyAppModeSurface } from './lib/app-mode';
import { AssistantThreadsView } from './views/AssistantThreadsView';
import { WorkspaceView } from './views/WorkspaceView';
import { HermesSettingsView } from './views/HermesSettingsView';
import { IconRail } from './components/layout/IconRail';
import { SidebarNav, type NavId } from './components/layout/SidebarNav';
import { NAV_TITLES } from './navigation/page-matrix';
import { MyIssuesView } from './views/MyIssuesView';
import { ProjectsView } from './views/ProjectsView';
import { AgentsView } from './views/AgentsView';
import { SquadsView } from './views/SquadsView';
import { AgentChatView } from './views/AgentChatView';
import { isCliAgent } from './lib/agent-cli';
import { StatCard } from './components/layout/StatCard';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card } from './components/ui/card';
import { Input } from './components/ui/input';
import { Separator } from './components/ui/separator';
import type {
  AgentConfig,
  AgentName,
  ActivityEvent,
  SessionId,
  SwarmMessage,
  SwarmSession,
  TaskNode,
  TaskStatus,
  WorkItem,
  WorkItemId,
} from '../shared/types';
import { ActivityRow } from './components/ActivityRow';
import { mergeActivityFeed, type ActivityFeedItem } from './lib/activity-format';
import { cn } from './lib/utils';
import type { PlannedTask } from './lib/planned-task';
import { pushQuickAskAgentPending } from './lib/quick-ask-pending';
export interface AppProps {
  readonly engine: OrchestrationEngine;
  readonly bus: MessageBus;
  readonly configStore: ConfigStore;
  readonly agents: readonly AgentName[];
  readonly agentConfigs: readonly AgentConfig[];
  readonly persistenceStore: PersistenceStore;
  readonly rewiring?: boolean;
}

const ACTIVITY_LIMIT = 20;
const RECENT_TASKS_LIMIT = 10;

export function App(props: AppProps): JSX.Element {
  useEffect(() => {
    applyAppModeSurface('studio', 'main');
  }, []);
  return <StudioShell {...props} />;
}

function StudioShell(props: AppProps): JSX.Element {
  const {
    engine,
    bus,
    configStore,
    agents,
    agentConfigs,
    persistenceStore,
    rewiring = false,
  } = props;

  const [sessions, setSessions] = useState<readonly SwarmSession[]>(() =>
    engine.listSessions(),
  );
  const [workItems, setWorkItems] = useState<readonly WorkItem[]>([]);
  const [selectedId, setSelectedId] = useState<SessionId | null>(null);
  const [selectedWorkItemId, setSelectedWorkItemId] = useState<WorkItemId | null>(null);
  const [currentNav, setCurrentNav] = useState<NavId>('dashboard');
  const [draft, setDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [liveActivity, setLiveActivity] = useState<readonly SwarmMessage[]>([]);
  const [persistedActivity, setPersistedActivity] = useState<readonly ActivityEvent[]>([]);
  const [chatAgentName, setChatAgentName] = useState<AgentName | null>(null);

  useEffect(() => {
    const refresh = (): void => setSessions(engine.listSessions());
    return bus.subscribe({}, refresh);
  }, [engine, bus]);

  useEffect(() => {
    let cancelled = false;
    const refreshWorkItems = (): void => {
      void persistenceStore.listWorkItems().then((items) => {
        if (!cancelled) setWorkItems(items);
      });
    };
    refreshWorkItems();
    const unsub = bus.subscribe({}, refreshWorkItems);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [bus, persistenceStore]);

  const refreshWorkItems = useCallback((): void => {
    void persistenceStore.listWorkItems().then(setWorkItems);
  }, [persistenceStore]);

  useEffect(() => {
    let cancelled = false;
    const refreshActivities = (): void => {
      void persistenceStore.listActivities(ACTIVITY_LIMIT).then((events) => {
        if (!cancelled) setPersistedActivity(events);
      });
    };
    refreshActivities();
    const unsub = bus.subscribe({}, (msg) => {
      setLiveActivity((prev) => [msg, ...prev].slice(0, ACTIVITY_LIMIT));
      refreshActivities();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [bus, persistenceStore]);

  const activityFeed = useMemo(
    (): readonly ActivityFeedItem[] =>
      mergeActivityFeed(persistedActivity, liveActivity, ACTIVITY_LIMIT),
    [persistedActivity, liveActivity],
  );

  const selectedWorkItem = useMemo(
    () =>
      selectedWorkItemId === null
        ? undefined
        : workItems.find((w) => w.id === selectedWorkItemId),
    [selectedWorkItemId, workItems],
  );

  const selected: SwarmSession | undefined = useMemo(
    () =>
      selectedId === null ? undefined : sessions.find((s) => s.id === selectedId),
    [sessions, selectedId],
  );

  const metrics = useMemo(() => deriveDashboardMetrics(sessions), [sessions]);

  const liveSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'delivered').length,
    [sessions],
  );

  const sidebarAgents = useMemo(
    () =>
      agentConfigs
        .filter((cfg) => cfg.name.length > 0 && cfg.name !== '@coordinator')
        .map((cfg) => ({
          name: cfg.name,
          platform: cfg.platform,
          cli: isCliAgent(cfg),
          live: sessions.some(
            (s) =>
              s.status !== 'delivered' &&
              s.tasks.some(
                (t) =>
                  t.suggestedAgent === cfg.name &&
                  (t.status === 'in_progress' || t.status === 'assigned'),
              ),
          ),
        })),
    [agentConfigs, sessions],
  );

  const chatAgent = useMemo(
    () =>
      chatAgentName === null
        ? undefined
        : agentConfigs.find((c) => c.name === chatAgentName),
    [chatAgentName, agentConfigs],
  );

  const openAgentChat = useCallback((name: AgentName): void => {
    setChatAgentName(name);
    setSelectedId(null);
    setSelectedWorkItemId(null);
  }, []);

  const handlePinPlannedTask = useCallback(
    (task: PlannedTask): void => {
      const assignee =
        task.mode !== undefined && task.mode.startsWith('@')
          ? (task.mode as AgentName)
          : undefined;
      void persistenceStore
        .createWorkItem({
          title: task.title,
          status: 'todo',
          assigneeAgent: assignee,
        })
        .then(() => refreshWorkItems());
    },
    [persistenceStore, refreshWorkItems],
  );

  const handleDispatchPlannedTask = useCallback(
    (task: PlannedTask): void => {
      const goal =
        task.description !== undefined && task.description.length > 0
          ? `${task.title}\n\n${task.description}`
          : task.title;
      if (task.mode !== undefined && task.mode.startsWith('@')) {
        pushQuickAskAgentPending({
          agentName: task.mode as AgentName,
          text: goal,
          autoSubmit: true,
        });
        openAgentChat(task.mode as AgentName);
        return;
      }
      try {
        const created = engine.createSession(goal);
        setSessions(engine.listSessions());
        setSelectedId(created.id);
        setCurrentNav('inbox');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : String(err));
      }
    },
    [engine, openAgentChat],
  );

  const recentTasks = useMemo(
    () => flattenRecentTasks(sessions).slice(0, RECENT_TASKS_LIMIT),
    [sessions],
  );

  const openSession = useCallback((id: SessionId): void => {
    setSelectedId(id);
    setSelectedWorkItemId(null);
    setCurrentNav('inbox');
  }, []);

  const openWorkItem = useCallback((id: WorkItemId): void => {
    setSelectedWorkItemId(id);
    setSelectedId(null);
    setCurrentNav('issues');
  }, []);

  const handleCreateSession = useCallback(
    (event: FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      const trimmed = draft.trim();
      if (trimmed.length === 0) {
        setFormError('请输入任务描述。');
        return;
      }
      try {
        const created = engine.createSession(trimmed);
        setSessions(engine.listSessions());
        setSelectedId(created.id);
        setCurrentNav('inbox');
        setDraft('');
        setFormError(null);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : String(err));
      }
    },
    [draft, engine],
  );

  const handleNavSelect = useCallback((id: NavId): void => {
    setChatAgentName(null);
    setCurrentNav(id);
    if (id === 'dashboard') {
      setSelectedId(null);
      setSelectedWorkItemId(null);
    }
    if (id === 'issues') {
      setSelectedId(null);
      setSelectedWorkItemId(null);
    }
    if (
      id === 'assistant' ||
      id === 'workspace' ||
      id === 'inbox' ||
      id === 'new' ||
      id === 'runtimes' ||
      id === 'autopilot' ||
      id === 'skills' ||
      id === 'my-issues' ||
      id === 'projects' ||
      id === 'agents' ||
      id === 'squads' ||
      id === 'settings'
    ) {
      setSelectedWorkItemId(null);
    }
    if (id === 'settings' || id === 'agents') {
      setSelectedId(null);
    }
  }, []);

  useEffect(() => {
    return onDesktopOpenStudioNav((payload) => {
      const nav = payload.nav as NavId;
      if (nav in NAV_TITLES) {
        handleNavSelect(nav);
      }
    });
  }, [handleNavSelect]);

  const immersiveNav =
    currentNav === 'assistant' ||
    currentNav === 'workspace' ||
    currentNav === 'settings';

  const mainTitle =
    chatAgent !== undefined
      ? `与 ${chatAgent.name} 聊天`
      : selectedWorkItem !== undefined
      ? truncate(selectedWorkItem.title, 48) || 'Issue 详情'
      : selected !== undefined
        ? truncate(selected.userRequest, 48) || '会话详情'
        : NAV_TITLES[currentNav];

  return (
    <div className="hermes-studio-shell asf-page flex h-screen flex-col text-foreground" data-testid="app-shell">
      <CliStatusBar compact />
      {!isDesktopBridgeAvailable() && <StatusIsland />}
      {rewiring && (
        <div className="border-b border-border/60 bg-muted/40 px-4 py-1.5 text-center text-[11px] text-muted-foreground">
          正在同步 Agent 配置…
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <IconRail
          onAdd={() => {
            setCurrentNav('new');
            setSelectedId(null);
          }}
          onOpenWorkspace={() => handleNavSelect('workspace')}
        />

        <SidebarNav
          current={currentNav}
          onSelect={handleNavSelect}
          liveSessions={liveSessions}
          agents={sidebarAgents}
          chatAgentName={chatAgentName}
          onAgentChat={openAgentChat}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!immersiveNav && (
            <header className="asf-shell-chrome flex shrink-0 items-center justify-between border-b px-6 py-3">
              <div className="flex min-w-0 items-center gap-3">
                {(selected !== undefined || selectedWorkItem !== undefined || chatAgent !== undefined) && (
                  <button
                    type="button"
                    className="hermes-pet-toolbar-btn px-2 text-[12px] font-medium"
                    onClick={() => {
                      setSelectedId(null);
                      setSelectedWorkItemId(null);
                      setChatAgentName(null);
                    }}
                    data-testid="session-back"
                  >
                    返回
                  </button>
                )}
                <h1 className="truncate text-[15px] font-semibold tracking-tight">
                  {mainTitle}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="hermes-pet-toolbar-btn flex items-center gap-1.5 px-2.5 text-[12px]"
                  onClick={() => handleNavSelect('settings')}
                  data-testid="settings-toggle"
                >
                  <SettingsIcon className="h-3.5 w-3.5" />
                  设置
                </button>
              </div>
            </header>
          )}

          <main
            className={cn(
              'min-h-0 flex-1',
              immersiveNav ? 'overflow-hidden p-3' : 'overflow-y-auto p-6',
            )}
            aria-label="主内容"
          >
            {immersiveNav ? (
              chatAgent !== undefined ? (
                <AgentChatView
                  agent={chatAgent}
                  agentConfigs={agentConfigs}
                  onBack={() => setChatAgentName(null)}
                  onPinTask={handlePinPlannedTask}
                  onDispatchTask={handleDispatchPlannedTask}
                />
              ) : currentNav === 'assistant' ? (
                <AssistantThreadsView
                  agentConfigs={agentConfigs}
                  onOpenSettings={() => handleNavSelect('settings')}
                />
              ) : currentNav === 'workspace' ? (
                <WorkspaceView agentConfigs={agentConfigs} />
              ) : (
                <HermesSettingsView configStore={configStore} />
              )
            ) : (
            <div className="hermes-studio-card mx-auto min-h-full max-w-[1400px] p-1">
              <div className="p-5">
            {chatAgent !== undefined ? (
              <AgentChatView
                agent={chatAgent}
                agentConfigs={agentConfigs}
                onBack={() => setChatAgentName(null)}
                onPinTask={handlePinPlannedTask}
                onDispatchTask={handleDispatchPlannedTask}
              />
            ) : selectedWorkItem !== undefined ? (
              <IssueDetailView
                workItem={selectedWorkItem}
                session={
                  selectedWorkItem.sessionId === undefined
                    ? undefined
                    : sessions.find((s) => s.id === selectedWorkItem.sessionId)
                }
                agents={agents}
                bus={bus}
                persistenceStore={persistenceStore}
                onBack={() => setSelectedWorkItemId(null)}
                onOpenSession={openSession}
                onUpdated={refreshWorkItems}
              />
            ) : selected !== undefined ? (
              <SessionDetail
                session={selected}
                agents={agents}
                bus={bus}
              />
            ) : currentNav === 'dashboard' ? (
              <DashboardView
                metrics={metrics}
                activity={activityFeed}
                recentTasks={recentTasks}
                onSelectSession={openSession}
              />
            ) : currentNav === 'inbox' ? (
              <InboxView
                sessions={sessions}
                workItems={workItems}
                onSelect={openSession}
                onSelectWorkItem={openWorkItem}
              />
            ) : currentNav === 'issues' ? (
              <IssuesBoardView
                workItems={workItems}
                persistenceStore={persistenceStore}
                onSelect={openWorkItem}
                onRefresh={refreshWorkItems}
              />
            ) : currentNav === 'my-issues' ? (
              <MyIssuesView
                workItems={workItems}
                agents={agents}
                onSelect={openWorkItem}
              />
            ) : currentNav === 'autopilot' ? (
              <AutopilotView agents={agents} persistenceStore={persistenceStore} />
            ) : currentNav === 'skills' ? (
              <SkillStoreView />
            ) : currentNav === 'runtimes' ? (
              <RuntimesView />
            ) : currentNav === 'projects' ? (
              <ProjectsView
                workItems={workItems}
                sessions={sessions}
                onOpenIssues={() => {
                  setCurrentNav('issues');
                  setSelectedWorkItemId(null);
                }}
              />
            ) : currentNav === 'agents' ? (
              <AgentsView
                configStore={configStore}
                onChatWithAgent={(cfg) => openAgentChat(cfg.name)}
              />
            ) : currentNav === 'squads' ? (
              <SquadsView agents={agents} />
            ) : (
              <NewSessionView
                draft={draft}
                formError={formError}
                onDraftChange={setDraft}
                onSubmit={handleCreateSession}
                agentCount={agentConfigs.length}
                onGoToAgents={() => setCurrentNav('agents')}
              />
            )}
              </div>
            </div>
            )}
          </main>
        </div>
      </div>

    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

interface DashboardMetrics {
  readonly totalSessions: number;
  readonly inProgressTasks: number;
  readonly monthTokens: number;
  readonly pendingReview: number;
}

interface DashboardViewProps {
  readonly metrics: DashboardMetrics;
  readonly activity: readonly ActivityFeedItem[];
  readonly recentTasks: readonly FlatTaskRow[];
  readonly onSelectSession: (id: SessionId) => void;
}

function DashboardView(props: DashboardViewProps): JSX.Element {
  const { metrics, activity, recentTasks, onSelectSession } = props;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6" data-testid="dashboard-view">
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <StatCard
          value={metrics.totalSessions}
          label="会话总数"
          hint={`${metrics.totalSessions} 个蜂群会话`}
          icon={<LayoutDashboard className="h-3.5 w-3.5" />}
        />
        <StatCard
          value={metrics.inProgressTasks}
          label="进行中任务"
          hint="已分派或执行中的子任务"
          icon={<CircleDot className="h-3.5 w-3.5" />}
        />
        <StatCard
          value={formatTokenCount(metrics.monthTokens)}
          label="本月 Token 消耗"
          hint="来自已提交产物"
          icon={<Coins className="h-3.5 w-3.5" />}
        />
        <StatCard
          value={metrics.pendingReview}
          label="待审查任务"
          hint="已提交产物或审查中会话"
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="min-w-0" aria-label="最近动态">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            最近动态
          </h3>
          {activity.length === 0 ? (
            <div className="hermes-pet-panel border-dashed p-4 text-sm text-muted-foreground">
              暂无协作消息 — 创建会话后将在此显示蜂群活动。
            </div>
          ) : (
            <div
              className="divide-y divide-border overflow-hidden border border-border"
              data-testid="recent-activity"
            >
              {activity.map((item) => (
                <ActivityRow
                  key={item.id}
                  item={item}
                  onSelectSession={onSelectSession}
                />
              ))}
            </div>
          )}
        </section>

        <section className="min-w-0" aria-label="最近任务">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            最近任务
          </h3>
          {recentTasks.length === 0 ? (
            <Card className="border-dashed p-4 text-sm text-muted-foreground">
              暂无任务。
            </Card>
          ) : (
            <div
              className="divide-y divide-border overflow-hidden border border-border"
              data-testid="recent-tasks"
            >
              {recentTasks.map(({ task, session }) => (
                <button
                  key={`${session.id}-${task.id}`}
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/50"
                >
                  <TaskStatusRing status={task.status} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-foreground">
                      {truncate(task.goal, 80) || '（空目标）'}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <code className="rounded-sm border bg-muted px-1 py-0.5 font-mono text-[10px]">
                        {session.id.slice(0, 8)}
                      </code>
                      <span>{task.suggestedAgent}</span>
                      <span>·</span>
                      <span>{STATUS_LABEL[task.status] ?? task.status}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatRelativeTime(task.assignedAt ?? session.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inbox & new session
// ---------------------------------------------------------------------------

function InboxView(props: {
  readonly sessions: readonly SwarmSession[];
  readonly workItems: readonly WorkItem[];
  readonly onSelect: (id: SessionId) => void;
  readonly onSelectWorkItem: (id: WorkItemId) => void;
}): JSX.Element {
  const { sessions, workItems, onSelect, onSelectWorkItem } = props;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6" data-testid="inbox-view">
      <section>
        <SidebarHeading label="工作项" count={workItems.length} />
        {workItems.length === 0 ? (
          <p className="px-2 text-sm text-muted-foreground">暂无持久化工作项。</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {workItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm',
                    'hover:bg-accent/60',
                  )}
                  onClick={() => {
                    if (item.sessionId !== undefined) onSelect(item.sessionId);
                    else onSelectWorkItem(item.id);
                  }}
                  disabled={false}
                >
                  <span className="truncate font-medium">{item.title}</span>
                  <Badge variant="secondary" className="shrink-0 text-[10px] uppercase">
                    {item.status}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <SidebarHeading label="会话" count={sessions.length} />
        <SessionList
          sessions={sessions}
          selectedId={null}
          onSelect={onSelect}
        />
      </section>
    </div>
  );
}

function NewSessionView(props: {
  readonly draft: string;
  readonly formError: string | null;
  readonly onDraftChange: (value: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly agentCount: number;
  readonly onGoToAgents: () => void;
}): JSX.Element {
  const { draft, formError, onDraftChange, onSubmit, agentCount, onGoToAgents } = props;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4" data-testid="new-session-view">
      {agentCount === 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
        >
          <div>
            <strong>尚未配置智能体。</strong>{' '}
            请先添加至少一个智能体（需要 API Key），并勾选协调者角色。
          </div>
          <button
            type="button"
            onClick={onGoToAgents}
            className="self-start rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 transition-colors"
          >
            前往配置智能体 →
          </button>
        </div>
      )}
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-semibold tracking-tight">新建会话</h2>
        <p className="mb-5 text-sm text-muted-foreground">
          描述你想让蜂群完成的任务，协调者将拆解并派发给工作者。
        </p>
        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-3"
          aria-label="新建会话"
        >
          <Input
            type="text"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="描述你想让蜂群完成的任务"
            aria-label="新会话请求"
            data-testid="new-session-input"
            className="h-10"
          />
          <Button type="submit" data-testid="new-session-submit">
            开始
          </Button>
        </form>
      </Card>
      {formError !== null && (
        <div
          role="alert"
          data-testid="new-session-error"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground"
        >
          {formError}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Session detail (canvas + mention + tasks)
// ---------------------------------------------------------------------------

function SessionDetail(props: {
  readonly session: SwarmSession;
  readonly agents: readonly AgentName[];
  readonly bus: MessageBus;
}): JSX.Element {
  const { session, agents, bus } = props;
  return (
    <div
      className="mx-auto flex max-w-5xl flex-col gap-6"
      data-testid="session-detail-view"
    >
      <SessionView session={session} agents={agents} bus={bus} />
      <ExecutionStream sessionId={session.id} bus={bus} />
      <MentionChannel session={session} bus={bus} />
    </div>
  );
}

function SidebarHeading({
  label,
  count,
}: {
  label: string;
  count: number;
}): JSX.Element {
  return (
    <div className="flex items-center justify-between px-2 py-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </span>
      <span className="text-[11px] tabular-nums text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

interface SessionListProps {
  readonly sessions: readonly SwarmSession[];
  readonly selectedId: SessionId | null;
  readonly onSelect: (id: SessionId) => void;
}

function SessionList(props: SessionListProps): JSX.Element {
  const { sessions, selectedId, onSelect } = props;
  if (sessions.length === 0) {
    return (
      <div
        className="flex flex-col items-center gap-2 rounded-md border border-dashed py-10 text-center text-xs text-muted-foreground"
        data-testid="session-list-empty"
      >
        <Inbox className="h-5 w-5" />
        暂无会话
      </div>
    );
  }
  const ordered = [...sessions].sort((a, b) => b.createdAt - a.createdAt);
  return (
    <ul className="flex flex-col gap-1" data-testid="session-list">
      {ordered.map((s) => {
        const active = s.id === selectedId;
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s.id)}
              data-testid={`session-item-${s.id}`}
              className={cn(
                'flex w-full flex-col gap-1.5 rounded-md border border-transparent px-3 py-2.5 text-left transition-colors',
                'hover:bg-accent hover:text-accent-foreground',
                active && 'border-border bg-accent text-accent-foreground',
              )}
            >
              <span className="text-[13px] font-medium leading-snug">
                {truncate(s.userRequest, 48) || '（空请求）'}
              </span>
              <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <StatusBadge status={s.status} />
                <span>{formatRelativeTime(s.createdAt)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface SessionViewProps {
  readonly session: SwarmSession;
  readonly agents: readonly AgentName[];
  readonly bus: MessageBus;
}

function SessionView(props: SessionViewProps): JSX.Element {
  const { session, agents, bus } = props;

  const visibleAgents = useMemo<readonly AgentName[]>(() => {
    const seen = new Set<AgentName>();
    const out: AgentName[] = [];
    for (const a of agents) {
      if (!seen.has(a)) {
        seen.add(a);
        out.push(a);
      }
    }
    for (const t of session.tasks) {
      if (!seen.has(t.suggestedAgent)) {
        seen.add(t.suggestedAgent);
        out.push(t.suggestedAgent);
      }
    }
    return out;
  }, [agents, session.tasks]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-2xl font-semibold leading-tight tracking-tight">
            {truncate(session.userRequest, 96) || '（空请求）'}
          </h2>
          <StatusBadge status={session.status} />
        </div>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>ID</span>
          <code className="rounded-sm border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
            {session.id.slice(0, 8)}
          </code>
          <Separator orientation="vertical" className="h-3" />
          <span>创建于</span>
          <span className="text-foreground">
            {new Date(session.createdAt).toLocaleString()}
          </span>
          <Separator orientation="vertical" className="h-3" />
          <span>任务</span>
          <span className="tabular-nums text-foreground">
            {session.tasks.length}
          </span>
        </p>
      </header>

      <Card className="flex justify-center p-3">
        <SwarmCanvas
          session={session}
          agents={visibleAgents}
          bus={bus}
          width={640}
          height={400}
        />
      </Card>

      {session.tasks.length === 0 && session.status !== 'delivered' ? (
        <Card className="border-dashed p-6 text-center text-sm text-muted-foreground">
          {session.status === 'created' || session.status === 'decomposing'
            ? '协调者正在拆解任务…'
            : session.status === 'dispatching'
              ? '正在分派任务…'
              : '当前会话没有任务。请确保已配置智能体并设置了协调者。'}
        </Card>
      ) : session.delivery !== undefined ? (
        <DeliveryView session={session} />
      ) : (
        <TaskTable session={session} />
      )}
    </div>
  );
}

function DeliveryView({ session }: { readonly session: SwarmSession }): JSX.Element {
  const delivery = session.delivery;
  if (delivery === undefined) return <></>;
  return (
    <Card className="p-6" data-testid="delivery-view">
      <div className="mb-3 flex items-center gap-2">
        <Badge variant="success">已交付</Badge>
        <span className="text-xs text-muted-foreground">
          {delivery.artifacts.length} 件产物 ·{' '}
          {new Date(delivery.deliveredAt).toLocaleString()}
        </span>
      </div>
      <p
        data-testid="delivery-summary"
        className="m-0 max-w-[70ch] whitespace-pre-wrap text-[15px] leading-relaxed"
      >
        {delivery.summary}
      </p>
      {delivery.artifacts.length > 0 && (
        <div className="mt-5 flex flex-col">
          {delivery.artifacts.map((art, i) => (
            <div
              key={i}
              className={cn(i === 0 ? 'pt-0' : 'mt-4 border-t pt-4')}
            >
              <div className="mb-2 flex items-center gap-2">
                <Badge variant="outline">产物 {i + 1}</Badge>
                <span className="text-[11px] text-muted-foreground">
                  {art.tokensUsed} tokens
                </span>
              </div>
              <pre className="m-0 max-h-60 overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-3 font-mono text-xs leading-relaxed text-foreground">
                {stringifyContent(art.content)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function TaskTable({ session }: { readonly session: SwarmSession }): JSX.Element {
  if (session.tasks.length === 0) {
    return (
      <Card
        className="flex flex-col items-center gap-2 border-dashed py-10 text-center text-sm text-muted-foreground"
        data-testid="task-table-empty"
      >
        <CornerUpRight className="h-5 w-5" />
        暂无任务 — 协调者还没产出任务拆解。
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden p-0" data-testid="task-table">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <Th>#</Th>
            <Th>目标</Th>
            <Th>建议负责人</Th>
            <Th>状态</Th>
          </tr>
        </thead>
        <tbody>
          {session.tasks.map((t, i) => (
            <tr key={t.id} className="border-t">
              <Td>
                <span className="tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, '0')}
                </span>
              </Td>
              <Td>{truncate(t.goal, 80)}</Td>
              <Td>
                <code className="rounded-sm border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  {t.suggestedAgent}
                </code>
              </Td>
              <Td>
                <StatusBadge status={t.status} />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function TaskStatusRing({ status }: { readonly status: TaskStatus }): JSX.Element {
  return (
    <span
      className={cn(
        'mt-0.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-background',
        TASK_RING_CLASS[status] ?? 'bg-muted-foreground ring-muted',
      )}
      aria-label={STATUS_LABEL[status] ?? status}
    />
  );
}

function Th({ children }: { children: ReactNode }): JSX.Element {
  return (
    <th className="border-b bg-muted/40 px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
      {children}
    </th>
  );
}

function Td({ children }: { children: ReactNode }): JSX.Element {
  return <td className="px-4 py-3 align-top text-foreground">{children}</td>;
}

function StatusBadge({ status }: { readonly status: string }): JSX.Element {
  const variant = STATUS_VARIANT[status] ?? 'outline';
  const label = STATUS_LABEL[status] ?? status;
  return (
    <Badge
      variant={variant}
      data-status={status}
      className="px-2 py-0.5 text-[10px]"
    >
      {label}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Derived data helpers
// ---------------------------------------------------------------------------

interface FlatTaskRow {
  readonly task: TaskNode;
  readonly session: SwarmSession;
}

function deriveDashboardMetrics(sessions: readonly SwarmSession[]): DashboardMetrics {
  const monthStart = startOfMonth(Date.now());
  let inProgressTasks = 0;
  let pendingReview = 0;
  let monthTokens = 0;

  for (const session of sessions) {
    if (session.status === 'reviewing') pendingReview += 1;

    for (const task of session.tasks) {
      if (task.status === 'in_progress' || task.status === 'assigned') {
        inProgressTasks += 1;
      }
      if (task.status === 'submitted') pendingReview += 1;
      if (task.artifact !== undefined && session.createdAt >= monthStart) {
        monthTokens += task.artifact.tokensUsed;
      }
    }

    if (session.delivery !== undefined && session.delivery.deliveredAt >= monthStart) {
      for (const art of session.delivery.artifacts) {
        monthTokens += art.tokensUsed;
      }
    }
  }

  return {
    totalSessions: sessions.length,
    inProgressTasks,
    monthTokens,
    pendingReview,
  };
}

function flattenRecentTasks(sessions: readonly SwarmSession[]): FlatTaskRow[] {
  const rows: FlatTaskRow[] = [];
  for (const session of sessions) {
    for (const task of session.tasks) {
      rows.push({ task, session });
    }
  }
  return rows.sort((a, b) => {
    const ta = a.task.assignedAt ?? a.session.createdAt;
    const tb = b.task.assignedAt ?? b.session.createdAt;
    return tb - ta;
  });
}

function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function startOfMonth(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

const TASK_RING_CLASS: Record<TaskStatus, string> = {
  unassigned: 'bg-muted-foreground ring-muted',
  assigned: 'bg-muted-foreground/70 ring-muted-foreground/20',
  in_progress: 'bg-amber-500 ring-amber-500/30',
  submitted: 'bg-foreground/50 ring-foreground/15',
  approved: 'bg-emerald-500 ring-emerald-500/30',
  failed: 'bg-red-500 ring-red-500/30',
};

const STATUS_VARIANT: Record<
  string,
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'success'
  | 'warning'
  | 'info'
  | 'accent'
> = {
  created: 'info',
  decomposing: 'info',
  dispatching: 'warning',
  executing: 'warning',
  reviewing: 'accent',
  delivered: 'success',
  unassigned: 'outline',
  assigned: 'info',
  in_progress: 'warning',
  submitted: 'accent',
  approved: 'success',
  failed: 'destructive',
};

const STATUS_LABEL: Record<string, string> = {
  created: '已创建',
  decomposing: '拆解中',
  dispatching: '派发中',
  executing: '执行中',
  reviewing: '审查中',
  delivered: '已交付',
  unassigned: '未分派',
  assigned: '已分派',
  in_progress: '进行中',
  submitted: '已提交',
  approved: '已通过',
  failed: '失败',
};

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return `${s.slice(0, Math.max(0, n - 1))}…`;
}

function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(ms).toLocaleDateString();
}

function stringifyContent(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
