/**
 * System-level Dynamic Island (Windows) — always-visible top pill.
 * Click → Quick Ask; hover or active CLI → expand status.
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { getCliPoolSnapshot, subscribeCliPool } from '../cli-bridge';
import {
  openMainInMode,
  openQuickAskOverlay,
  reportIslandSize,
} from '../lib/desktop-bridge';
import { cn } from '../lib/utils';

const SIZE_IDLE = { width: 240, height: 56 };
const SIZE_ACTIVE = { width: 420, height: 72 };

export function SystemIsland(): JSX.Element {
  const [snap, setSnap] = useState(getCliPoolSnapshot);
  const [hovered, setHovered] = useState(false);

  useEffect(() => subscribeCliPool(setSnap), []);

  const active = snap.running > 0 || snap.queued > 0;
  const expanded = hovered || active;

  useEffect(() => {
    reportIslandSize(expanded ? SIZE_ACTIVE : SIZE_IDLE);
  }, [expanded]);

  const progress =
    snap.maxConcurrent > 0 ? Math.min(1, snap.running / snap.maxConcurrent) : 0;

  return (
    <div
      className="flex w-full justify-center bg-transparent px-2 pt-1"
      data-testid="system-island-wrap"
    >
      <button
        type="button"
        className={cn(
          'asf-assistant-pill relative w-full cursor-pointer overflow-hidden rounded-full text-left',
          'transition-[padding,min-width] duration-300 ease-[var(--ease-smooth)]',
          expanded ? 'px-5 py-2.5' : 'px-4 py-2',
        )}
        data-testid="system-island"
        aria-label={active ? 'Agent 运行状态，点击快速提问' : '点击快速提问'}
        onClick={() => openQuickAskOverlay()}
        onContextMenu={(e) => {
          e.preventDefault();
          openMainInMode('assistant');
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="flex items-center justify-center gap-2 text-[11px] font-medium">
          {active ? (
            <>
              <span
                className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/70 asf-live-pulse"
                style={{ '--live-color': 'oklch(0.72 0 0)' } as CSSProperties}
              />
              <span className="truncate text-foreground/90">
                {snap.running > 0 && `${snap.running} 路 CLI 运行中`}
                {snap.running > 0 && snap.queued > 0 && ' · '}
                {snap.queued > 0 && `${snap.queued} 个排队`}
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-foreground/55" />
              <span className="truncate text-foreground/85">
                {expanded ? '有什么可以帮你的？' : '个人助手'}
              </span>
              {expanded && (
                <span className="shrink-0 text-[10px] text-muted-foreground">Ctrl+Shift+Space</span>
              )}
            </>
          )}
        </div>

        {active && (
          <div
            className="absolute inset-x-4 bottom-1.5 h-0.5 overflow-hidden rounded-full bg-border"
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
      </button>
    </div>
  );
}
