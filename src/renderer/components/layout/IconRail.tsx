/**
 * HermesPet-style slim icon rail — warm accent, soft chrome.
 */

import { Plus, Sparkles } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface IconRailProps {
  readonly onAdd?: () => void;
  readonly onOpenWorkspace?: () => void;
}

export function IconRail({ onAdd, onOpenWorkspace }: IconRailProps): JSX.Element {
  return (
    <div className="hermes-studio-rail asf-shell-chrome flex h-full w-16 shrink-0 flex-col items-center gap-3 border-r py-3">
      <button
        type="button"
        className={cn(
          'grid h-10 w-10 place-items-center rounded-2xl',
          'bg-[color-mix(in_oklch,var(--hermes-lavender)_55%,transparent)] text-[oklch(0.38_0.06_295)]',
          'shadow-sm transition-colors hover:bg-[color-mix(in_oklch,var(--hermes-lavender)_75%,transparent)]',
        )}
        aria-label="工作区"
        onClick={() => onOpenWorkspace?.()}
      >
        <Sparkles className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={cn(
          'grid h-10 w-10 place-items-center rounded-2xl text-[13px] font-bold shadow-sm',
          'bg-[color-mix(in_oklch,var(--hermes-peach)_80%,white)] text-[oklch(0.35_0.04_55)]',
        )}
        aria-label="账户"
      >
        P
      </button>

      <div className="flex-1" />

      <button
        type="button"
        onClick={onAdd}
        className={cn(
          'grid h-9 w-9 place-items-center rounded-full border border-dashed border-border/90',
          'text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary',
        )}
        aria-label="新建"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
