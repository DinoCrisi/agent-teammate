/**
 * Horizontal marquee when text overflows — HermesPet TODO + truncation fallback.
 */

import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export interface HermesMarqueeTextProps {
  readonly text: string;
  readonly className?: string;
  readonly maxWidthClass?: string;
}

export function HermesMarqueeText(props: HermesMarqueeTextProps): JSX.Element {
  const { text, className, maxWidthClass = 'max-w-[200px]' } = props;
  const containerRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (container === null || measure === null) return;
    const check = (): void => {
      setOverflow(measure.scrollWidth > container.clientWidth + 2);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(container);
    return () => ro.disconnect();
  }, [text]);

  return (
    <span ref={containerRef} className={cn('hermes-marquee-host inline-block overflow-hidden', maxWidthClass)}>
      <span
        ref={measureRef}
        className="pointer-events-none invisible absolute whitespace-nowrap opacity-0"
        aria-hidden
      >
        {text}
      </span>
      <span
        className={cn(
          'inline-block whitespace-nowrap font-mono text-[11px]',
          overflow && 'hermes-marquee-scroll',
          className,
        )}
      >
        {text}
      </span>
    </span>
  );
}
