/**
 * HermesPet-style task list header + dismiss spring + "all done" state.
 */

import { useCallback, useMemo, useState } from 'react';
import { CheckCircle2, ListChecks } from 'lucide-react';
import type { PlannedTask } from '../lib/planned-task';
import { TaskCard } from './TaskCard';
import { cn } from '../lib/utils';

export interface TaskCardListProps {
  readonly tasks: readonly PlannedTask[];
  readonly defaultPlatform?: string;
  readonly onPinTask?: (task: PlannedTask) => void;
  readonly onDispatchTask?: (task: PlannedTask) => void;
}

export function TaskCardList(props: TaskCardListProps): JSX.Element {
  const { tasks, defaultPlatform, onPinTask, onDispatchTask } = props;
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [exiting, setExiting] = useState<ReadonlySet<string>>(() => new Set());

  const visible = useMemo(
    () => tasks.filter((t) => !dismissed.has(t.id)),
    [tasks, dismissed],
  );

  const dismiss = useCallback((taskId: string, after?: () => void): void => {
    setExiting((prev) => new Set([...prev, taskId]));
    window.setTimeout(() => {
      setDismissed((prev) => new Set([...prev, taskId]));
      setExiting((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      after?.();
    }, 280);
  }, []);

  const allDone = visible.length === 0 && tasks.length > 0;

  return (
    <div className="flex flex-col gap-2" data-testid="task-card-list">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <ListChecks className="h-3.5 w-3.5" />
        <span>待办 · {tasks.length} 项</span>
      </div>

      {visible.map((task, i) => (
        <div
          key={task.id}
          className={cn(
            'asf-animate-in',
            i === 0 && 'asf-stagger-1',
            i === 1 && 'asf-stagger-2',
            i === 2 && 'asf-stagger-3',
            i >= 3 && 'asf-stagger-4',
            exiting.has(task.id) && 'asf-task-exit',
          )}
        >
          <TaskCard
            task={task}
            defaultPlatform={defaultPlatform}
            onPin={
              onPinTask !== undefined
                ? (t) => {
                    onPinTask(t);
                    dismiss(t.id);
                  }
                : undefined
            }
            onDispatch={
              onDispatchTask !== undefined
                ? (t) => {
                    onDispatchTask(t);
                    dismiss(t.id);
                  }
                : undefined
            }
            onSkip={(t) => dismiss(t.id)}
          />
        </div>
      ))}

      {allDone && (
        <div
          className="flex items-center gap-1.5 py-1 text-xs text-muted-foreground asf-animate-fade-in"
          data-testid="task-card-list-done"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500/90" />
          都安排好啦 ✓
        </div>
      )}
    </div>
  );
}
