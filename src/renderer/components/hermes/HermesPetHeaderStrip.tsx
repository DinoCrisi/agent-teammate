/**
 * Chat window top pet strip — HermesPet PetHeaderStrip.swift port (tool status + working glow).
 */

import { Loader2 } from 'lucide-react';
import type { AssistantRuntimeSnapshot } from '../../../shared/assistant-runtime-types';
import type { PermissionRequest, QuestionRequest } from '../../../shared/permission-types';
import { toolKindVerb } from '../../../shared/tool-kind';
import {
  formatRuntimeStatusText,
  formatRuntimeStepText,
} from '../../lib/assistant-runtime-bridge';
import { HermesPetGhost } from '../HermesPetGhost';
import { HermesMarqueeText } from './HermesMarqueeText';
import { HermesPermissionCard } from './HermesPermissionCard';
import { HermesQuestionCard } from './HermesQuestionCard';
import { HermesToolProgressBar } from './HermesToolProgressBar';
import { cn } from '../../lib/utils';

export interface HermesPetHeaderStripProps {
  readonly petName?: string;
  readonly runtime: AssistantRuntimeSnapshot;
  readonly engineLabel: string;
  readonly poolRunning?: number;
  readonly threadStreaming?: boolean;
  /** Island/chat window uses drag region; studio embed does not. */
  readonly draggable?: boolean;
  readonly permission?: PermissionRequest | null;
  readonly question?: QuestionRequest | null;
}

export function HermesPetHeaderStrip(props: HermesPetHeaderStripProps): JSX.Element {
  const {
    petName = '云朵',
    runtime,
    engineLabel,
    poolRunning = 0,
    threadStreaming = false,
    draggable = true,
    permission = null,
    question = null,
  } = props;

  const permissionMode = permission !== null || question !== null;

  const working =
    runtime.taskActive ||
    runtime.currentTool !== null ||
    poolRunning > 0 ||
    threadStreaming;

  const statusText = formatRuntimeStatusText(runtime, '在这呢');
  const stepText = formatRuntimeStepText(runtime);
  const toolMode = runtime.currentTool !== null;

  return (
    <div
      className={cn(
        'flex shrink-0 flex-col border-b border-white/35 transition-colors duration-500',
        draggable && 'hermes-island-drag',
        toolMode || permissionMode ? 'hermes-pet-header-strip-tool min-h-[28px]' : 'h-7',
        working && !toolMode && !permissionMode && 'hermes-pet-header-strip-working',
      )}
      data-testid="hermes-pet-header-strip"
      data-working={working ? 'true' : 'false'}
    >
      <div className="flex h-7 items-center gap-2 px-2.5">
        <span className={cn(working && 'hermes-pet-sprite-glow inline-flex rounded-full')}>
          <HermesPetGhost size={20} />
        </span>
        <div
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1 text-[11px]',
            draggable && 'hermes-island-no-drag',
          )}
        >
          <span className="shrink-0 font-medium text-foreground/90">{petName}</span>
          <span className="text-muted-foreground">·</span>
          {toolMode && runtime.currentTool !== null ? (
            <>
              <span className="shrink-0 font-medium text-foreground/85">
                {toolKindVerb(runtime.currentTool.kind)}
              </span>
              {runtime.currentTool.arg.length > 0 && (
                <HermesMarqueeText
                  text={runtime.currentTool.arg}
                  className="text-muted-foreground"
                  maxWidthClass="max-w-[140px]"
                />
              )}
            </>
          ) : (
            <span className="truncate text-muted-foreground">{statusText}</span>
          )}
          {stepText !== null && (
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{stepText}</span>
          )}
        </div>
        <div
          className={cn(
            'flex shrink-0 items-center gap-1.5 text-[10px] text-muted-foreground',
            draggable && 'hermes-island-no-drag',
          )}
        >
          {working && <Loader2 className="h-3 w-3 animate-spin text-violet-500" />}
          <span className="max-w-[6rem] truncate">{engineLabel}</span>
        </div>
      </div>
      {toolMode && (
        <div className={cn('px-3 pb-1.5 pt-0.5', draggable && 'hermes-island-no-drag')}>
          <HermesToolProgressBar runtime={runtime} tintClass="bg-violet-500/80" />
        </div>
      )}
      {permissionMode && (
        <div className={cn('px-2.5 pb-2 pt-1', draggable && 'hermes-island-no-drag')}>
          {permission !== null ? (
            <HermesPermissionCard request={permission} />
          ) : question !== null ? (
            <HermesQuestionCard request={question} />
          ) : null}
        </div>
      )}
    </div>
  );
}
