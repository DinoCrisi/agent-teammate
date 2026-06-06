/**
 * ResizableSplitPane — flex-based drag divider.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export interface ResizableSplitPaneProps {
  readonly left: React.ReactNode;
  readonly right: React.ReactNode;
  readonly storageKey?: string;
  readonly defaultRightWidth?: number;
  readonly minRightPx?: number;
  readonly minLeftPx?: number;
  readonly className?: string;
}

export function ResizableSplitPane(props: ResizableSplitPaneProps): JSX.Element {
  const {
    left,
    right,
    storageKey,
    defaultRightWidth = 400,
    minRightPx = 280,
    minLeftPx = 240,
    className,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const [rightWidth, setRightWidth] = useState(defaultRightWidth);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (storageKey === undefined) return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return;
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed >= minRightPx) setRightWidth(parsed);
    } catch {
      /* ignore */
    }
  }, [minRightPx, storageKey]);

  const persistWidth = useCallback(
    (width: number): void => {
      if (storageKey === undefined) return;
      try {
        window.localStorage.setItem(storageKey, String(Math.round(width)));
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  );

  useEffect(() => {
    const onMove = (event: MouseEvent): void => {
      if (!draggingRef.current || containerRef.current === null) return;
      const rect = containerRef.current.getBoundingClientRect();
      const width = rect.right - event.clientX;
      const maxRight = rect.width - minLeftPx;
      setRightWidth(Math.max(minRightPx, Math.min(maxRight, width)));
    };
    const onUp = (): void => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      persistWidth(rightWidth);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [minLeftPx, minRightPx, persistWidth, rightWidth]);

  return (
    <div
      ref={containerRef}
      className={cn('flex min-h-0 flex-1 overflow-hidden', className)}
      data-testid="resizable-split-pane"
    >
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        className="hermes-split-handle w-1.5 shrink-0 cursor-col-resize bg-white/25 hover:bg-violet-300/45"
        onMouseDown={() => {
          draggingRef.current = true;
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        data-testid="split-handle"
      />
      <div
        className="min-h-0 shrink-0 overflow-hidden"
        style={{ width: rightWidth, maxWidth: '55%' }}
      >
        {right}
      </div>
    </div>
  );
}
