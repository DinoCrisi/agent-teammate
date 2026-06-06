import { cn } from '../../lib/utils';

export function Spinner({ className }: { className?: string }): JSX.Element {
  return (
    <span
      className={cn(
        'inline-block h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/30 border-t-foreground',
        className,
      )}
      style={{ animation: 'ui-spin 0.7s linear infinite' }}
    />
  );
}
