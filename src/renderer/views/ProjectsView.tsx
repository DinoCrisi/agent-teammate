/**
 * Projects — groups work items by `projectKey` (Multica projects parity).
 */

import { useMemo } from 'react';
import { FolderKanban } from 'lucide-react';
import type { SwarmSession, WorkItem } from '../../shared/types';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';

export interface ProjectsViewProps {
  readonly workItems: readonly WorkItem[];
  readonly sessions: readonly SwarmSession[];
  readonly onOpenIssues: () => void;
}

interface ProjectBucket {
  readonly key: string;
  readonly label: string;
  readonly openCount: number;
  readonly linkedCount: number;
  readonly isDefault: boolean;
}

export function ProjectsView(props: ProjectsViewProps): JSX.Element {
  const { workItems, sessions, onOpenIssues } = props;

  const buckets = useMemo((): ProjectBucket[] => {
    const map = new Map<string, { open: number; linked: number }>();
    for (const item of workItems) {
      if (item.status === 'cancelled' || item.status === 'done') continue;
      const key = item.projectKey ?? 'general';
      const entry = map.get(key) ?? { open: 0, linked: 0 };
      entry.open += 1;
      if (item.sessionId !== undefined) entry.linked += 1;
      map.set(key, entry);
    }
    if (!map.has('general')) {
      map.set('general', { open: 0, linked: 0 });
    }
    return [...map.entries()]
      .map(([key, stats]) => ({
        key,
        label: key === 'general' ? 'General' : key,
        openCount: stats.open,
        linkedCount: stats.linked,
        isDefault: key === 'general',
      }))
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.label.localeCompare(b.label);
      });
  }, [workItems]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="projects-view">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Projects</h2>
        <p className="text-sm text-muted-foreground">
          工作项按 projectKey 分组；会话自动归入 General 项目。
        </p>
      </div>

      <p className="text-xs text-muted-foreground">
        {sessions.length} swarm sessions · {buckets.length} project{buckets.length === 1 ? '' : 's'}
      </p>

      <ul className="flex flex-col gap-3">
        {buckets.map((bucket) => (
          <li key={bucket.key}>
            <Card className="p-5" data-testid={`project-card-${bucket.key}`}>
              <div className="flex items-start gap-3">
                <FolderKanban className="mt-0.5 h-5 w-5 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{bucket.label}</span>
                    {bucket.isDefault && (
                      <Badge variant="info" className="text-[10px]">
                        default
                      </Badge>
                    )}
                    <Badge variant="secondary" className="text-[10px] font-mono">
                      {bucket.key}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {bucket.openCount} open issues · {bucket.linkedCount} linked to sessions
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenIssues}
                  className="shrink-0 text-xs text-primary underline-offset-2 hover:underline"
                  data-testid="project-open-issues"
                >
                  打开 Issues
                </button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
