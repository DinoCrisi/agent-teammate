import { type HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface AvatarProps extends HTMLAttributes<HTMLDivElement> {
  initials?: string;
  color?: string;
}

export function Avatar({ initials, color, className, ...rest }: AvatarProps): JSX.Element {
  return (
    <div
      className={cn(
        'inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-semibold uppercase text-white',
        className,
      )}
      style={{ background: color ?? 'oklch(0.4 0 0)' }}
      {...rest}
    >
      {initials ?? '·'}
    </div>
  );
}
