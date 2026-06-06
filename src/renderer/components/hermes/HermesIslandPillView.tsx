/**
 * Dynamic Island pill — idle/hover/tool-call morph (HermesPet DynamicIslandPillView port).
 */

import { Check, Loader2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AssistantRuntimeSnapshot } from '../../../shared/assistant-runtime-types';
import { toolKindVerb } from '../../../shared/tool-kind';
import {
  formatRuntimeStepText,
  runtimeElapsedSeconds,
} from '../../lib/assistant-runtime-bridge';
import { HermesPetGhost } from '../HermesPetGhost';
import { HermesMarqueeText } from './HermesMarqueeText';
import { HermesToolProgressBar } from './HermesToolProgressBar';
import { cn } from '../../lib/utils';

export type IslandConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export interface HermesIslandPillViewProps {
  readonly statusText: string;
  readonly runtime: AssistantRuntimeSnapshot;
  readonly connectionStatus?: IslandConnectionStatus;
  readonly working?: boolean;
  readonly poolRunning?: number;
  readonly onActivate: () => void;
}

export function HermesIslandPillView(props: HermesIslandPillViewProps): JSX.Element {
  const {
    statusText,
    runtime,
    connectionStatus = 'connected',
    working = false,
    poolRunning = 0,
    onActivate,
  } = props;
  const [hovered, setHovered] = useState(false);

  const toolMode = runtime.currentTool !== null;
  const doneFlash = runtime.showDoneFlash;
  const expanded =
    hovered || working || poolRunning > 0 || toolMode || doneFlash || runtime.taskActive;

  const stepText = formatRuntimeStepText(runtime);
  const elapsed = runtimeElapsedSeconds(runtime);

  const toolLine = useMemo(() => {
    if (runtime.currentTool === null) return null;
    const verb = toolKindVerb(runtime.currentTool.kind);
    return { verb, arg: runtime.currentTool.arg };
  }, [runtime.currentTool]);

  const rightIcon =
    doneFlash ? (
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" strokeWidth={2.5} />
    ) : working || poolRunning > 0 || toolMode ? (
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-violet-300" strokeWidth={2.5} />
    ) : connectionStatus === 'disconnected' ? (
      <X className="h-3.5 w-3.5 shrink-0 text-red-400" strokeWidth={2.5} />
    ) : (
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={2.5} />
    );

  if (toolMode && toolLine !== null) {
    return (
      <button
        type="button"
        className={cn(
          'hermes-island-pill-dark hermes-island-drag flex w-full min-w-[280px] max-w-[360px] flex-col gap-1.5 rounded-[22px] px-3 py-2.5 text-white/95 transition-all duration-300',
          'hermes-island-tool-mode',
        )}
        data-testid="hermes-island-pill"
        data-expanded="true"
        data-tool-mode="true"
        onClick={onActivate}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        aria-label="打开个人助手"
      >
        <div className="flex items-center gap-2">
          <HermesPetGhost size={20} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1 text-[11px] font-semibold">
              <span className="shrink-0">{toolLine.verb}</span>
              {toolLine.arg.length > 0 && (
                <HermesMarqueeText
                  text={toolLine.arg}
                  className="text-white/75"
                  maxWidthClass="max-w-[160px]"
                />
              )}
              {stepText !== null && (
                <span className="shrink-0 font-mono text-[10px] text-white/55">· {stepText}</span>
              )}
              {elapsed !== null && (
                <span className="shrink-0 font-mono text-[10px] text-white/55">· {elapsed}s</span>
              )}
            </div>
          </div>
          {rightIcon}
        </div>
        <HermesToolProgressBar runtime={runtime} tintClass="bg-violet-300" />
      </button>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        'hermes-island-pill-dark hermes-island-drag flex items-center gap-2 rounded-full px-3 font-medium text-white/95 transition-all duration-300 ease-out',
        expanded ? 'min-w-[240px] py-2.5 text-[12px]' : 'min-w-[280px] py-2 text-[11px] hover:scale-[1.01]',
        doneFlash && 'hermes-island-done-flash',
      )}
      data-testid="hermes-island-pill"
      data-expanded={expanded ? 'true' : 'false'}
      onClick={onActivate}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label="打开个人助手"
    >
      <HermesPetGhost size={expanded ? 24 : 22} />
      <span className="min-w-0 flex-1 truncate text-left">{statusText}</span>
      {rightIcon}
    </button>
  );
}
