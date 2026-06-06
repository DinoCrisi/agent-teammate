/**
 * Autopilot / Heartbeat job management UI.
 *
 * Validates: Requirement 15
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock, Play, Trash2 } from 'lucide-react';
import type { AgentName, WakeupJob, WakeupJobKind } from '../../shared/types';
import type { PersistenceStore } from '../../persistence/browser';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';

export interface AutopilotViewProps {
  readonly agents: readonly AgentName[];
  readonly persistenceStore: PersistenceStore;
}

const KIND_LABEL: Record<WakeupJobKind, string> = {
  heartbeat: 'Heartbeat',
  autopilot: 'Autopilot',
};

export function AutopilotView(props: AutopilotViewProps): JSX.Element {
  const { agents, persistenceStore } = props;
  const [jobs, setJobs] = useState<readonly WakeupJob[]>([]);
  const [kind, setKind] = useState<WakeupJobKind>('autopilot');
  const [agentName, setAgentName] = useState<string>(agents[0] ?? '@coordinator');
  const [intervalMin, setIntervalMin] = useState('15');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback((): void => {
    void persistenceStore.listWakeupJobs().then(setJobs);
  }, [persistenceStore]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (agents.length > 0 && !agents.includes(agentName as AgentName)) {
      setAgentName(agents[0]!);
    }
  }, [agents, agentName]);

  const handleCreate = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const minutes = Number(intervalMin);
      if (!Number.isFinite(minutes) || minutes <= 0) {
        setError('间隔必须为正数（分钟）。');
        return;
      }
      setError(null);
      try {
        await persistenceStore.createWakeupJob({
          kind,
          agentName: agentName as AgentName,
          intervalMs: Math.round(minutes * 60_000),
          title: title.trim() || undefined,
        });
        setTitle('');
        refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [agentName, intervalMin, kind, persistenceStore, refresh, title],
  );

  const toggleJob = useCallback(
    async (job: WakeupJob): Promise<void> => {
      await persistenceStore.updateWakeupJob(job.id, { enabled: !job.enabled });
      refresh();
    },
    [persistenceStore, refresh],
  );

  const deleteJob = useCallback(
    async (id: string): Promise<void> => {
      await persistenceStore.deleteWakeupJob(id);
      refresh();
    },
    [persistenceStore, refresh],
  );

  const workerAgents = agents.filter((a) => a !== '@coordinator');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="autopilot-view">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Autopilot</h2>
        <p className="text-sm text-muted-foreground">
          DB-backed 唤醒队列 — Heartbeat 领取待办；Autopilot 定时创建 WorkItem + Session。
        </p>
      </div>

      <Card className="p-5">
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">类型</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as WakeupJobKind)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                data-testid="wakeup-kind"
              >
                <option value="heartbeat">Heartbeat</option>
                <option value="autopilot">Autopilot</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Agent</span>
              <select
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                data-testid="wakeup-agent"
              >
                {(workerAgents.length > 0 ? workerAgents : ['@coordinator']).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">间隔（分钟）</span>
              <Input
                type="number"
                min={1}
                value={intervalMin}
                onChange={(e) => setIntervalMin(e.target.value)}
                data-testid="wakeup-interval"
              />
            </label>
            {kind === 'autopilot' && (
              <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                <span className="text-muted-foreground">任务标题模板</span>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="留空则自动生成"
                  data-testid="wakeup-title"
                />
              </label>
            )}
          </div>
          <Button type="submit" size="sm" className="self-start" data-testid="wakeup-create">
            <Play className="h-3.5 w-3.5" />
            添加调度
          </Button>
        </form>
        {error !== null && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </Card>

      <div className="divide-y divide-border overflow-hidden border border-border">
        {jobs.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">暂无唤醒任务。</p>
        ) : (
          jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm"
              data-testid={`wakeup-job-${job.id}`}
            >
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              <Badge variant={job.enabled ? 'info' : 'secondary'}>{KIND_LABEL[job.kind]}</Badge>
              <span className="font-medium">{job.agentName}</span>
              <span className="text-xs text-muted-foreground">
                每 {Math.round(job.intervalMs / 60_000)} 分钟 · 下次{' '}
                {new Date(job.nextRunAt).toLocaleString()}
              </span>
              {job.title !== undefined && (
                <span className="truncate text-xs text-muted-foreground">「{job.title}」</span>
              )}
              <div className="ml-auto flex gap-1">
                <Button variant="outline" size="sm" onClick={() => void toggleJob(job)}>
                  {job.enabled ? '暂停' : '启用'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void deleteJob(job.id)}
                  aria-label="删除"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
