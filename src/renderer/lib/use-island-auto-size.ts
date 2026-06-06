import { useEffect, useRef, type RefObject } from 'react';
import { reportIslandSize } from './desktop-bridge';

/** Resize Electron island window to match rendered content (HermesPet-style tight bounds). */
export function useIslandAutoSize(deps: readonly unknown[] = []): RefObject<HTMLDivElement> {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (el === null) return;

    const publish = (): void => {
      const rect = el.getBoundingClientRect();
      const width = Math.ceil(rect.width);
      const height = Math.ceil(rect.height);
      if (width > 0 && height > 0) {
        reportIslandSize({ width, height });
      }
    };

    publish();
    const ro = new ResizeObserver(() => publish());
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caller controls remeasure triggers
  }, deps);

  return rootRef;
}
