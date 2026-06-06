/**
 * Paperclip-style activity row for the dashboard feed.
 */

import { Bot } from 'lucide-react';
import type { SessionId } from '../../shared/types';
import type { ActivityFeedItem } from '../lib/activity-format';
import { cn } from '../lib/utils';

export interface ActivityRowProps {
  readonly item: ActivityFeedItem;
  readonly onSelectSession?: (id: SessionId) => void;
  readonly className?: string;
}

export function ActivityRow(props: ActivityRowProps): JSX.Element {
  const { item, onSelectSession, className } = props;
  const clickable = item.sessionId !== undefined && onSelectSession !== undefined;

  const inner = (
    <>
      <span
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-muted text-muted-foreground"
        aria-hidden
      >
        <Bot className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-foreground">
          <span className="font-medium">{item.actorName}</span>{' '}
          <span className="text-muted-foreground">{item.verb}</span>
        </span>
        {item.detail !== undefined && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {item.detail}
          </span>
        )}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {formatRelativeTime(item.createdAt)}
      </span>
    </>
  );

  if (!clickable) {
    return (
      <div
        className={cn(
          'flex w-full items-start gap-3 px-4 py-3 text-left text-sm',
          className,
        )}
        data-testid="activity-row"
      >
        {inner}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectSession!(item.sessionId!)}
      className={cn(
        'flex w-full items-start gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/50',
        className,
      )}
      data-testid="activity-row"
    >
      {inner}
    </button>
  );
}

function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(ms).toLocaleDateString();
}
