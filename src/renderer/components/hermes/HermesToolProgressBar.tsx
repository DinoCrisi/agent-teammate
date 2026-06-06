/**
 * Apple Music–style mini progress bar — HermesPet DynamicIslandController.toolProgressBar port.
 */

import { useEffect, useState } from 'react';
import type { AssistantRuntimeSnapshot } from '../../../shared/assistant-runtime-types';
import { cn } from '../../lib/utils';

export interface HermesToolProgressBarProps {
  readonly runtime: AssistantRuntimeSnapshot;
  readonly tintClass?: string;
  readonly className?: string;
}

export function HermesToolProgressBar(props: HermesToolProgressBarProps): JSX.Element {
  const { runtime, tintClass = 'bg-violet-400', className } = props;
  const [ratio, setRatio] = useState(0.06);

  useEffect(() => {
    const tick = (): void => {
      const stepRatio =
        runtime.stepStarted > 0
          ? Math.min(1, runtime.stepEnded / runtime.stepStarted)
          : 0;
      const elapsed =
        runtime.taskStartedAt !== null
          ? (Date.now() - runtime.taskStartedAt) / 1000
          : 0;
      const expected =
        runtime.stepStarted > 0 ? Math.max(8, runtime.stepStarted * 4) : 25;
      const timeRatio = Math.min(0.92, elapsed / expected);
      setRatio(Math.max(0.06, stepRatio, timeRatio));
    };
    tick();
    const id = window.setInterval(tick, 34);
    return () => window.clearInterval(id);
  }, [runtime.stepEnded, runtime.stepStarted, runtime.taskStartedAt]);

  return (
    <div
      className={cn('hermes-tool-progress-track relative h-[3px] w-full overflow-hidden rounded-full', className)}
      data-testid="hermes-tool-progress"
    >
      <div
        className={cn('hermes-tool-progress-fill absolute inset-y-0 left-0 rounded-full', tintClass)}
        style={{ width: `${Math.round(ratio * 100)}%` }}
      />
      <div
        className="hermes-tool-progress-head absolute top-0 h-full w-[1.2px] rounded-full bg-white/90 blur-[0.5px]"
        style={{ left: `calc(${Math.round(ratio * 100)}% - 1px)` }}
      />
    </div>
  );
}
