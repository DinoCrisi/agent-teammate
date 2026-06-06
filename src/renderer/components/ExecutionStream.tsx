/**
 * Live execution stream for a session — subscribes to `task:progress`
 * and lifecycle events on the message bus.
 *
 * Validates: Requirements 12.5
 */

import { useEffect, useMemo, useState } from 'react';
import type { MessageBus } from '../../message-bus';
import type { ExecutionEventName, SessionId, SwarmMessage } from '../../shared/types';
import { Card } from './ui/card';

const TASK_EVENTS = new Set<ExecutionEventName>([
  'task:queued',
  'task:dispatch',
  'task:running',
  'task:progress',
  'task:completed',
  'task:failed',
  'task:cancelled',
]);

interface StreamLine {
  readonly key: string;
  readonly text: string;
  readonly kind: 'stdout' | 'stderr' | 'meta';
}

export interface ExecutionStreamProps {
  readonly sessionId: SessionId;
  readonly bus: MessageBus;
}

export function ExecutionStream(props: ExecutionStreamProps): JSX.Element {
  const { sessionId, bus } = props;
  const [lines, setLines] = useState<readonly StreamLine[]>([]);

  useEffect(() => {
    setLines([]);
    return bus.subscribe({ sessionId, kind: 'status' }, (msg) => {
      const line = messageToLine(msg);
      if (line === null) return;
      setLines((prev) => [...prev, line].slice(-200));
    });
  }, [bus, sessionId]);

  const body = useMemo(() => {
    if (lines.length === 0) {
      return (
        <p className="text-xs text-muted-foreground">
          任务执行时将在此显示流式输出（task:progress）。
        </p>
      );
    }
    return (
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-foreground">
        {lines.map((l) => (
          <span
            key={l.key}
            className={
              l.kind === 'stderr'
                ? 'text-amber-600 dark:text-amber-400'
                : l.kind === 'meta'
                  ? 'text-muted-foreground'
                  : undefined
            }
          >
            {l.text}
          </span>
        ))}
      </pre>
    );
  }, [lines]);

  return (
    <Card className="flex flex-col gap-2 p-4" data-testid="execution-stream">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        执行流
      </h3>
      {body}
    </Card>
  );
}

function messageToLine(msg: SwarmMessage): StreamLine | null {
  const payload = msg.payload as {
    event?: unknown;
    sessionId?: unknown;
    stream?: unknown;
    text?: unknown;
    status?: unknown;
    errorMessage?: unknown;
  } | null;
  if (payload === null || typeof payload !== 'object') return null;
  if (typeof payload.event !== 'string' || !TASK_EVENTS.has(payload.event as ExecutionEventName)) {
    return null;
  }
  const event = payload.event as ExecutionEventName;
  const key = `${msg.timestamp}-${event}-${Math.random().toString(36).slice(2, 8)}`;

  if (event === 'task:progress') {
    const stream = payload.stream === 'stderr' ? 'stderr' : 'stdout';
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (text.length === 0) return null;
    return { key, text, kind: stream };
  }

  const label = EVENT_LABEL[event] ?? event;
  const extra =
    event === 'task:failed' && typeof payload.errorMessage === 'string'
      ? ` — ${payload.errorMessage.slice(0, 120)}`
      : '';
  return {
    key,
    text: `[${label}]${extra}\n`,
    kind: 'meta',
  };
}

const EVENT_LABEL: Partial<Record<ExecutionEventName, string>> = {
  'task:queued': 'queued',
  'task:dispatch': 'claimed',
  'task:running': 'running',
  'task:completed': 'completed',
  'task:failed': 'failed',
  'task:cancelled': 'cancelled',
};
