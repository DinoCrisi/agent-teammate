/**
 * Issue detail — WorkItem properties + linked Swarm session (Paperclip IssueDetail subset).
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CornerUpRight, ExternalLink } from 'lucide-react';
import type {
  ActivityEvent,
  AgentName,
  SessionId,
  SwarmSession,
  WorkItem,
  WorkItemStatus,
} from '../../shared/types';
import type { MessageBus } from '../../message-bus';
import type { PersistenceStore } from '../../persistence/browser';
import { workItemStatusFromSession } from '../../persistence/browser';
import { ExecutionStream } from '../components/ExecutionStream';
import { MentionChannel } from '../components/MentionChannel';
import { SwarmCanvas } from '../../visualization';
import {
  BOARD_COLUMNS,
  WORK_ITEM_STATUS_LABEL,
  WORK_ITEM_STATUS_VARIANT,
} from '../lib/work-item-board';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Separator } from '../components/ui/separator';
import { cn } from '../lib/utils';

export interface IssueDetailViewProps {
  readonly workItem: WorkItem;
  readonly session: SwarmSession | undefined;
  readonly agents: readonly AgentName[];
  readonly bus: MessageBus;
  readonly persistenceStore: PersistenceStore;
  readonly onBack: () => void;
  readonly onOpenSession: (sessionId: SessionId) => void;
  readonly onUpdated: () => void;
}

export function IssueDetailView(props: IssueDetailViewProps): JSX.Element {
  const {
    workItem,
    session,
    agents,
    bus,
    persistenceStore,
    onBack,
    onOpenSession,
    onUpdated,
  } = props;

  const [title, setTitle] = useState(workItem.title);
  const [status, setStatus] = useState<WorkItemStatus>(workItem.status);
  const [assignee, setAssignee] = useState(workItem.assigneeAgent ?? '');
  const [saving, setSaving] = useState(false);
  const [activities, setActivities] = useState<readonly ActivityEvent[]>([]);

  useEffect(() => {
    setTitle(workItem.title);
    setStatus(workItem.status);
    setAssignee(workItem.assigneeAgent ?? '');
  }, [workItem]);

  useEffect(() => {
    let cancelled = false;
    void persistenceStore.listActivities(50).then((rows) => {
      if (cancelled) return;
      const filtered =
        workItem.sessionId === undefined
          ? rows
          : rows.filter((a) => a.sessionId === workItem.sessionId);
      setActivities(filtered);
    });
    return () => {
      cancelled = true;
    };
  }, [persistenceStore, workItem.sessionId, workItem.updatedAt]);

  const derivedStatus =
    session !== undefined ? workItemStatusFromSession(session) : undefined;

  const save = useCallback(
    async (patch: {
      title?: string;
      status?: WorkItemStatus;
      assigneeAgent?: AgentName;
    }): Promise<void> => {
      setSaving(true);
      try {
        await persistenceStore.updateWorkItem(workItem.id, {
          title: patch.title,
          status: patch.status,
          assigneeAgent: patch.assigneeAgent,
        });
        onUpdated();
      } finally {
        setSaving(false);
      }
    },
    [onUpdated, persistenceStore, workItem.id],
  );

  const handleTitleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      const trimmed = title.trim();
      if (trimmed.length === 0 || trimmed === workItem.title) return;
      void save({ title: trimmed });
    },
    [save, title, workItem.title],
  );

  const handleStatusChange = useCallback(
    (next: WorkItemStatus): void => {
      setStatus(next);
      void save({ status: next });
    },
    [save],
  );

  const handleAssigneeBlur = useCallback((): void => {
    const trimmed = assignee.trim();
    const next = trimmed.length === 0 ? undefined : (trimmed as AgentName);
    if (next === workItem.assigneeAgent) return;
    void save({ assigneeAgent: next });
  }, [assignee, save, workItem.assigneeAgent]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6" data-testid="issue-detail-view">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} data-testid="issue-back">
          返回看板
        </Button>
        <Badge variant={WORK_ITEM_STATUS_VARIANT[status]}>{WORK_ITEM_STATUS_LABEL[status]}</Badge>
        {derivedStatus !== undefined && derivedStatus !== status && (
          <span className="text-xs text-muted-foreground">
            会话推导状态：{WORK_ITEM_STATUS_LABEL[derivedStatus]}
          </span>
        )}
        {saving && <span className="text-xs text-muted-foreground">保存中…</span>}
      </div>

      <Card className="p-5">
        <form onSubmit={handleTitleSubmit} className="flex flex-col gap-3">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            标题
          </label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              const trimmed = title.trim();
              if (trimmed.length > 0 && trimmed !== workItem.title) {
                void save({ title: trimmed });
              }
            }}
            className="text-base font-semibold"
            data-testid="issue-title-input"
          />
        </form>

        <Separator className="my-4" />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              状态
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BOARD_COLUMNS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleStatusChange(s)}
                  className={cn(
                    'rounded-md border px-2 py-1 text-[11px]',
                    status === s
                      ? 'border-foreground bg-accent text-foreground'
                      : 'border-border text-muted-foreground hover:bg-accent/50',
                  )}
                  data-testid={`issue-status-${s}`}
                >
                  {WORK_ITEM_STATUS_LABEL[s]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleStatusChange('cancelled')}
                className={cn(
                  'rounded-md border px-2 py-1 text-[11px]',
                  status === 'cancelled'
                    ? 'border-destructive bg-destructive/10 text-destructive'
                    : 'border-border text-muted-foreground hover:bg-accent/50',
                )}
              >
                取消
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="issue-assignee"
              className="mb-2 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              负责人
            </label>
            <Input
              id="issue-assignee"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              onBlur={handleAssigneeBlur}
              placeholder="@agent"
              className="h-9"
              data-testid="issue-assignee-input"
            />
          </div>
        </div>

        <Separator className="my-4" />

        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            关联会话
          </p>
          {workItem.sessionId === undefined ? (
            <p className="text-sm text-muted-foreground">尚未关联 Swarm 会话。</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-1 text-xs">{workItem.sessionId}</code>
              {session !== undefined && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenSession(workItem.sessionId!)}
                  data-testid="issue-open-session"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  打开会话
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {session !== undefined && (
        <section className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold tracking-tight">Swarm 执行</h3>
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{session.userRequest}</p>
              <Badge variant="info">{session.status}</Badge>
            </div>
            <SwarmCanvas
              session={session}
              agents={agents}
              bus={bus}
              width={640}
              height={360}
            />
          </Card>
          <ExecutionStream sessionId={session.id} bus={bus} />
          <MentionChannel session={session} bus={bus} />
        </section>
      )}

      <section>
        <h3 className="mb-3 text-sm font-semibold tracking-tight">活动</h3>
        {activities.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无活动记录。</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {activities.map((ev) => (
              <li
                key={ev.id}
                className="flex items-start gap-2 rounded-md border border-border/60 px-3 py-2 text-sm"
              >
                <CornerUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-medium">{ev.actorName}</span>
                    <span className="text-muted-foreground"> · {ev.action}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(ev.createdAt).toLocaleString()}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
