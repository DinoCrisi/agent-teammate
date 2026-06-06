/**
 * Compact pin card strip — HermesPet PinCardOverlay simplified embed.
 */

import { Pin, X } from 'lucide-react';
import { usePinStore, unpinCard } from '../../lib/pin-bridge';
import { cn } from '../../lib/utils';

export interface HermesPinDockProps {
  readonly onOpenPin?: (content: string) => void;
  readonly className?: string;
}

export function HermesPinDock({ onOpenPin, className }: HermesPinDockProps): JSX.Element | null {
  const { pins } = usePinStore();
  if (pins.length === 0) return null;

  return (
    <div
      className={cn('flex gap-2 overflow-x-auto border-b border-white/30 px-3 py-2', className)}
      data-testid="hermes-pin-dock"
    >
      {pins.map((pin) => (
        <div
          key={pin.id}
          className="hermes-pin-card relative min-w-[180px] max-w-[220px] shrink-0 rounded-xl border border-white/45 bg-white/50 p-2"
        >
          <button
            type="button"
            className="absolute right-1 top-1 rounded-full p-0.5 text-muted-foreground hover:bg-white/60"
            aria-label="取消 Pin"
            onClick={() => void unpinCard(pin.id)}
          >
            <X className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="block w-full pr-5 text-left"
            onClick={() => onOpenPin?.(pin.content)}
          >
            <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
              <Pin className="h-3 w-3" />
              {pin.modeLabel}
            </div>
            <p className="m-0 line-clamp-2 text-[11px] font-medium text-foreground">{pin.title}</p>
          </button>
        </div>
      ))}
    </div>
  );
}
