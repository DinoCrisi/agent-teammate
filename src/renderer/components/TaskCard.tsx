/**
 * HermesPet-style task card — Pin / 分派 / 跳过.
 */

import { Pin, Play, SkipForward } from 'lucide-react';
import type { PlannedTask } from '../lib/planned-task';
import { platformStyle, resolveModeStyle } from '../lib/agent-platform-style';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { cn } from '../lib/utils';

export interface TaskCardProps {
  readonly task: PlannedTask;
  readonly defaultPlatform?: string;
  readonly onPin?: (task: PlannedTask) => void;
  readonly onDispatch?: (task: PlannedTask) => void;
  readonly onSkip?: (task: PlannedTask) => void;
  readonly dismissed?: boolean;
}

export function TaskCard(props: TaskCardProps): JSX.Element | null {
  const { task, defaultPlatform, onPin, onDispatch, onSkip, dismissed } = props;
  if (dismissed) return null;

  const style = resolveModeStyle(task.mode, defaultPlatform);

  return (
    <Card
      className={cn('asf-glass-lite asf-hover-lift rounded-xl border border-border/80 p-3', style.bgClass)}
      data-testid={`task-card-${task.id}`}
    >
      <div className="mb-2 flex items-center gap-2">
        <PlatformDot
          platform={
            task.mode?.startsWith('cli:')
              ? task.mode
              : task.mode !== undefined && !task.mode.startsWith('@')
                ? `cli:${task.mode}`
                : defaultPlatform
          }
        />
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {style.label}
        </span>
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-snug text-foreground">{task.title}</p>
          {task.description !== undefined && task.description.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{task.description}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {task.mode !== undefined && (
              <Badge variant="outline" className={cn('text-[10px]', style.textClass)}>
                {task.mode.startsWith('@') ? task.mode : style.label}
              </Badge>
            )}
            {task.priority === 'high' && (
              <Badge variant="destructive" className="text-[10px]">
                高优先级
              </Badge>
            )}
            {task.pinned === true && (
              <Badge variant="secondary" className="text-[10px]">
                已固定
              </Badge>
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {onPin !== undefined && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => onPin(task)}
            data-testid={`task-card-pin-${task.id}`}
          >
            <Pin className="h-3 w-3" />
            固定
          </Button>
        )}
        {onDispatch !== undefined && (
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => onDispatch(task)}
            data-testid={`task-card-dispatch-${task.id}`}
          >
            <Play className="h-3 w-3" />
            分派
          </Button>
        )}
        {onSkip !== undefined && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-muted-foreground"
            onClick={() => onSkip(task)}
            data-testid={`task-card-skip-${task.id}`}
          >
            <SkipForward className="h-3 w-3" />
            跳过
          </Button>
        )}
      </div>
    </Card>
  );
}

export function PlatformDot(props: {
  readonly platform?: string;
  readonly className?: string;
}): JSX.Element {
  const style = platformStyle(props.platform);
  return (
    <span
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full', props.className)}
      style={{ background: style.color }}
      title={style.label}
    />
  );
}
