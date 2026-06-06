/**
 * My Issues — work items assigned to the selected agent.
 *
 * Multica route: `my-issues`
 */

import { useMemo, useState } from 'react';
import { UserCircle } from 'lucide-react';
import type { AgentName, WorkItem } from '../../shared/types';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { cn } from '../lib/utils';

export interface MyIssuesViewProps {
  readonly workItems: readonly WorkItem[];
  readonly agents: readonly AgentName[];
  readonly onSelect: (id: WorkItem['id']) => void;
}

export function MyIssuesView(props: MyIssuesViewProps): JSX.Element {
  const { workItems, agents, onSelect } = props;
  const [assignee, setAssignee] = useState<AgentName>(
    agents.find((a) => a !== '@coordinator') ?? '@coordinator',
  );

  const mine = useMemo(
    () =>
      workItems.filter(
        (w) =>
          w.status !== 'cancelled' &&
          w.status !== 'done' &&
          (w.assigneeAgent === assignee ||
            (w.assigneeAgent === undefined && assignee === '@coordinator')),
      ),
    [workItems, assignee],
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="my-issues-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">My Issues</h2>
          <p className="text-sm text-muted-foreground">
            分配给当前智能体的未完成工作项。
          </p>
        </div>
        <select
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value as AgentName)}
          data-testid="my-issues-assignee"
        >
          {agents.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {mine.length === 0 ? (
        <Card className="border-dashed p-10 text-center text-sm text-muted-foreground">
          <UserCircle className="mx-auto mb-2 h-6 w-6" />
          暂无分配给 {assignee} 的 open issues。
        </Card>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="my-issues-list">
          {mine.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-md border px-4 py-3 text-left text-sm',
                  'hover:bg-accent',
                )}
                data-testid={`my-issue-${item.id}`}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                <Badge variant="secondary" className="shrink-0 text-[10px]">
                  {item.status}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
