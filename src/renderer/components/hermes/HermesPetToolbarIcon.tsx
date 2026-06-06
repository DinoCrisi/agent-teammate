import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function HermesPetToolbarIcon(props: {
  readonly label: string;
  readonly onClick: () => void;
  readonly active?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className={cn(
        'hermes-pet-toolbar-btn',
        props.active && 'hermes-pet-toolbar-btn-active',
      )}
    >
      {props.children}
    </button>
  );
}
