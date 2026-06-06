/**
 * Streaming / thinking indicator — HermesPet breathe-style dots.
 */

import { cn } from '../lib/utils';

export function StreamingIndicator(props: {
  readonly label?: string;
  readonly className?: string;
}): JSX.Element {
  const { label = '正在思考', className } = props;
  return (
    <div
      className={cn('inline-flex items-center gap-2 text-xs text-muted-foreground', className)}
      data-testid="streaming-indicator"
      aria-live="polite"
    >
      <span className="inline-flex items-center gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="inline-block h-1.5 w-1.5 rounded-full bg-current"
            style={{
              animation: `ui-pulse-dot 1.2s var(--ease-smooth) infinite`,
              animationDelay: `${i * 0.18}s`,
            }}
          />
        ))}
      </span>
      {label}
    </div>
  );
}
