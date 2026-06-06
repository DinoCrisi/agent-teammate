/**
 * Windows 版「灵动岛」状态条 — CLI 并行 / 排队（中性色，无渐变）。
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { getCliPoolSnapshot, subscribeCliPool } from '../cli-bridge';
import { cn } from '../lib/utils';

export function StatusIsland(): JSX.Element | null {
  const [snap, setSnap] = useState(getCliPoolSnapshot);
  const [visible, setVisible] = useState(false);

  useEffect(() => subscribeCliPool(setSnap), []);

  useEffect(() => {
    if (snap.running > 0 || snap.queued > 0) {
      setVisible(true);
      return;
    }
    const t = window.setTimeout(() => setVisible(false), 400);
    return () => window.clearTimeout(t);
  }, [snap.running, snap.queued]);

  if (!visible && snap.running === 0 && snap.queued === 0) return null;

  const active = snap.running > 0;
  const progress =
    snap.maxConcurrent > 0 ? Math.min(1, snap.running / snap.maxConcurrent) : 0;

  return (
    <div
      className="pointer-events-none flex justify-center border-b border-border/40 px-4 py-2"
      data-testid="status-island-wrap"
    >
      <div
        className={cn(
          'asf-glass-lite relative min-w-[min(100%,420px)] overflow-hidden rounded-full px-4 py-2',
          'transition-opacity duration-300',
          active ? 'opacity-100' : 'opacity-90',
        )}
        style={{
          animation:
            snap.running + snap.queued > 0
              ? 'ui-slide-down-in var(--duration-smooth) var(--ease-smooth) both'
              : undefined,
        }}
        data-testid="status-island"
      >
        <div className="flex items-center justify-center gap-2 text-[11px] font-medium text-muted-foreground">
          {active && (
            <span
              className="inline-flex h-1.5 w-1.5 rounded-full bg-foreground/70 asf-live-pulse"
              style={{ '--live-color': 'oklch(0.72 0 0)' } as CSSProperties}
            />
          )}
          <span className="text-foreground/90">
            {snap.running > 0 && `${snap.running} 路 CLI 运行中`}
            {snap.running > 0 && snap.queued > 0 && ' · '}
            {snap.queued > 0 && `${snap.queued} 个排队`}
            {snap.running === 0 && snap.queued > 0 && `${snap.queued} 个任务排队中`}
          </span>
        </div>

        {active && (
          <div
            className="absolute inset-x-3 bottom-1 h-0.5 overflow-hidden rounded-full bg-border"
            role="progressbar"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-foreground/45 transition-[width] duration-500"
              style={{ width: `${Math.max(8, progress * 100)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
