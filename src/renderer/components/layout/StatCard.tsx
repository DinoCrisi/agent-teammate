/**
 * HermesPet-style dashboard stat tile.
 */

import { type ReactNode } from 'react';

export interface StatCardProps {
  readonly value: string | number;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: ReactNode;
}

export function StatCard({ value, label, hint, icon }: StatCardProps): JSX.Element {
  return (
    <div className="hermes-pet-panel asf-hover-lift flex flex-col gap-3 p-5 transition-shadow">
      <div className="flex items-start justify-between">
        <span className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
          {value}
        </span>
        {icon !== undefined && (
          <span className="grid h-7 w-7 place-items-center rounded-xl bg-[color-mix(in_oklch,var(--hermes-lavender)_35%,transparent)] text-[oklch(0.45_0.08_295)]">
            {icon}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-foreground">{label}</span>
        {hint !== undefined && (
          <span className="whitespace-pre-line text-[11px] text-muted-foreground">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}
