/**
 * Lightweight Dialog — implements just enough of the shadcn API for our
 * use cases without pulling in @radix-ui/react-dialog. The overlay and
 * content classnames mirror shadcn so visual parity is preserved.
 */

import {
  useEffect,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** HermesPet-style compact panel from top-center (Quick Ask). */
  variant?: 'center' | 'command' | 'floating';
}

export function Dialog({
  open,
  onOpenChange,
  children,
  variant = 'center',
}: DialogProps): JSX.Element | null {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  const isCommand = variant === 'command';
  const isFloating = variant === 'floating';

  if (isFloating) {
    return (
      <div
        className="w-full outline-none"
        role="dialog"
        aria-modal="true"
        style={{ animation: 'ui-slide-down-in var(--duration-smooth) var(--ease-smooth)' }}
      >
        <div className="asf-glass-lite relative grid w-full gap-4 rounded-2xl border border-border/80 p-5 shadow-lg">
          {children}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="absolute right-3 top-3 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-1 focus:ring-ring"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-foreground/8 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
      style={{ animation: 'ui-fade-in var(--duration-snappy) var(--ease-snappy)' }}
    >
      <div
        className={cn(
          'fixed z-50 grid w-full gap-4 p-6 shadow-lg',
          isCommand
            ? 'asf-glass-lite left-1/2 top-[12%] max-w-lg -translate-x-1/2 rounded-2xl border border-border/80'
            : 'asf-glass-lite max-w-2xl -translate-x-1/2 -translate-y-1/2 border border-border/80 bg-card left-1/2 top-1/2 rounded-2xl',
        )}
        style={
          isCommand
            ? { animation: 'ui-slide-down-in var(--duration-smooth) var(--ease-smooth)' }
            : { animation: 'ui-scale-in var(--duration-smooth) var(--ease-snappy)' }
        }
      >
        {children}
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-1 focus:ring-ring"
          aria-label="关闭"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function DialogHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div
      className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div
      className={cn('text-lg font-semibold leading-none tracking-tight', className)}
      {...props}
    />
  );
}

export function DialogDescription({ className, ...props }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return <div className={cn('text-sm text-muted-foreground', className)} {...props} />;
}
