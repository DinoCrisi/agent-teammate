import { Check } from 'lucide-react';
import { HermesPetGhost } from '../HermesPetGhost';

export interface HermesPetCollapsedPillProps {
  readonly statusText: string;
  readonly onExpand: () => void;
  /** When true, pill is a drag handle (expanded island) — no expand click. */
  readonly dragHandle?: boolean;
}

export function HermesPetCollapsedPill(props: HermesPetCollapsedPillProps): JSX.Element {
  const { statusText, onExpand, dragHandle = false } = props;
  const className = [
    'hermes-island-pill-dark flex w-full min-w-[280px] max-w-[400px] items-center gap-2 rounded-full px-3 py-2 text-[11px] font-medium transition-transform duration-200',
    dragHandle ? 'hermes-island-drag cursor-grab active:cursor-grabbing' : 'hermes-island-drag hover:scale-[1.01]',
  ].join(' ');

  if (dragHandle) {
    return (
      <div className={className} data-testid="hermes-island-pill" aria-label="灵动岛">
        <HermesPetGhost size={22} />
        <span className="min-w-0 flex-1 truncate text-left text-white/95">{statusText}</span>
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={2.5} />
      </div>
    );
  }

  return (
    <button
      type="button"
      className={className}
      data-testid="hermes-island-pill"
      onClick={onExpand}
      aria-label="展开个人助手"
    >
      <HermesPetGhost size={22} />
      <span className="min-w-0 flex-1 truncate text-left text-white/95">{statusText}</span>
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={2.5} />
    </button>
  );
}
