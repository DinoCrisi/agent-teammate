import { cn } from '../lib/utils';

export function AssistantTargetChip(props: {
  readonly active: boolean;
  readonly label: string;
  readonly hint?: string;
  readonly testId?: string;
  readonly onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={props.onClick}
      data-testid={props.testId}
      className={cn(
        'rounded-full border px-3 py-1 text-xs transition-all duration-200',
        props.active
          ? 'border-foreground/25 bg-accent font-medium text-foreground shadow-sm'
          : 'border-border text-muted-foreground hover:bg-accent/80 hover:text-foreground',
      )}
    >
      {props.label}
      {props.hint !== undefined && <span className="ml-1 opacity-60">({props.hint})</span>}
    </button>
  );
}
