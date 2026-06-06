/**
 * Single Pin card surface for floating pin windows.
 */

import { Pin, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PinCard } from '../../../shared/pin-types';
import { closePinWindow, fetchPinById, openPinInChat, unpinCard } from '../../lib/pin-bridge';
import { cn } from '../../lib/utils';

export interface HermesPinWindowProps {
  readonly pinId: string;
}

function formatRelativeTime(ts: number): string {
  const delta = Date.now() - ts;
  if (delta < 60_000) return '刚刚';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`;
  return new Date(ts).toLocaleDateString();
}

export function HermesPinWindow({ pinId }: HermesPinWindowProps): JSX.Element {
  const [pin, setPin] = useState<PinCard | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchPinById(pinId).then((card) => {
      if (!cancelled) setPin(card ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [pinId]);

  if (pin === null) {
    return (
      <div className="hermes-pet-window flex h-full items-center justify-center p-3 text-xs text-muted-foreground">
        加载 Pin…
      </div>
    );
  }

  const summary = pin.content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 2)
    .join(' · ');

  return (
    <div
      className={cn(
        'hermes-pet-window hermes-pin-float flex h-full flex-col overflow-hidden',
        'cursor-pointer transition-transform hover:scale-[1.015]',
      )}
      data-testid="hermes-pin-window"
      onClick={() => openPinInChat(pin.content)}
    >
      <div className="h-1 shrink-0 bg-gradient-to-r from-violet-400/80 to-orange-300/70" />
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="mb-1 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
              <Pin className="h-3 w-3" />
              {pin.modeLabel}
            </div>
            <p className="m-0 line-clamp-1 text-[13px] font-semibold text-foreground">{pin.title}</p>
          </div>
          <button
            type="button"
            className="hermes-island-no-drag shrink-0 rounded-full p-1 text-muted-foreground hover:bg-white/50"
            aria-label="关闭 Pin"
            onClick={(e) => {
              e.stopPropagation();
              void unpinCard(pin.id).then(() => closePinWindow());
            }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="m-0 line-clamp-2 flex-1 text-[11px] leading-relaxed text-muted-foreground">
          {summary.length > 0 ? summary : pin.content.slice(0, 120)}
        </p>
        <p className="mt-1 text-[10px] text-muted-foreground/80">
          {formatRelativeTime(pin.pinnedAt)} · 单击打开聊天
        </p>
      </div>
    </div>
  );
}
