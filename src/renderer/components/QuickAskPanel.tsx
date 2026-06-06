/**
 * Global Quick Ask overlay — tray / Ctrl+Shift+Space entry point.
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { AgentConfig, AgentName, SessionId } from '../../shared/types';
import type { OrchestrationEngine } from '../../orchestration';
import { closeQuickAskShell, onQuickAskOpen } from '../lib/desktop-bridge';
import { pushQuickAskAgentPending } from '../lib/quick-ask-pending';
import { submitQuickAskFromOverlay } from '../lib/quick-ask-handoff';
import { isCliAgent, parseCliAgentId } from '../lib/agent-cli';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

export interface QuickAskPanelProps {
  readonly engine?: OrchestrationEngine;
  readonly agentConfigs: readonly AgentConfig[];
  readonly onOpenAgentChat: (name: AgentName) => void;
  readonly onOpenSession: (sessionId: SessionId) => void;
  /** Floating system overlay — submits to main window via IPC. */
  readonly shellMode?: 'embedded' | 'overlay';
}

type QuickTarget = 'coordinator' | AgentName;

export function QuickAskPanel(props: QuickAskPanelProps): JSX.Element | null {
  const {
    engine,
    agentConfigs,
    onOpenAgentChat,
    onOpenSession,
    shellMode = 'embedded',
  } = props;
  const isOverlay = shellMode === 'overlay';
  const [open, setOpen] = useState(isOverlay);
  const [draft, setDraft] = useState('');
  const [contextText, setContextText] = useState('');
  const [target, setTarget] = useState<QuickTarget>('coordinator');
  const [error, setError] = useState<string | null>(null);

  const cliAgents = useMemo(
    () => agentConfigs.filter((a) => isCliAgent(a) && a.name.length > 0),
    [agentConfigs],
  );

  useEffect(() => {
    return onQuickAskOpen((payload) => {
      setOpen(true);
      setError(null);
      if (payload.contextText.length > 0) {
        setContextText(payload.contextText);
        setDraft((prev) =>
          prev.trim().length > 0 ? prev : `关于以下内容：\n\n${payload.contextText}`,
        );
      }
    });
  }, []);

  useEffect(() => {
    if (isOverlay) return;
    const onTestOpen = (): void => {
      setOpen(true);
      setError(null);
    };
    window.addEventListener('asf:quick-ask-open', onTestOpen);
    return () => window.removeEventListener('asf:quick-ask-open', onTestOpen);
  }, [isOverlay]);

  useEffect(() => {
    if (!isOverlay) return;
    document.documentElement.classList.add('asf-quick-ask-shell');
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.classList.remove('asf-quick-ask-shell');
      document.body.style.background = '';
    };
  }, [isOverlay]);

  const close = useCallback((): void => {
    if (isOverlay) {
      closeQuickAskShell();
      return;
    }
    setOpen(false);
    setError(null);
  }, [isOverlay]);

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      const text = draft.trim();
      if (text.length === 0) {
        setError('请输入问题或任务。');
        return;
      }
      try {
        if (isOverlay) {
          submitQuickAskFromOverlay({ target, text });
          setDraft('');
          setContextText('');
          close();
          return;
        }
        if (target === 'coordinator') {
          if (engine === undefined) {
            setError('协调者会话需要在主窗口中打开。');
            return;
          }
          const session = engine.createSession(text);
          onOpenSession(session.id);
        } else {
          pushQuickAskAgentPending({
            agentName: target,
            text,
            autoSubmit: true,
          });
          onOpenAgentChat(target);
        }
        setDraft('');
        setContextText('');
        close();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [close, draft, engine, isOverlay, onOpenAgentChat, onOpenSession, target],
  );

  if (!open && !isOverlay) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && close()}
      variant={isOverlay ? 'floating' : 'command'}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-orange-500/90" />
          有什么可以帮你的？
        </DialogTitle>
        <DialogDescription>
          随时提问 · 快捷键{' '}
          <kbd className="rounded-md border px-1.5 py-0.5 font-mono text-[10px]">Ctrl+Shift+Space</kbd>
          {contextText.length > 0 && ' · 已带入剪贴板选区'}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3" data-testid="quick-ask-form">
        <div className="flex flex-wrap gap-1.5">
          <TargetChip
            active={target === 'coordinator'}
            label="协调者（新会话）"
            testId="quick-ask-target-coordinator"
            onClick={() => setTarget('coordinator')}
          />
          {cliAgents.map((a) => (
            <TargetChip
              key={a.name}
              active={target === a.name}
              label={a.name}
              testId={`quick-ask-target-${a.name.replace(/^@/, '')}`}
              hint={parseCliAgentId(a.platform) ?? undefined}
              onClick={() => setTarget(a.name)}
            />
          ))}
        </div>
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={4}
          placeholder="说说你想做什么…"
          autoFocus
          data-testid="quick-ask-input"
        />
        {error !== null && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            <X className="mr-1 h-3.5 w-3.5" />
            取消
          </Button>
          <Button type="submit" size="sm" disabled={draft.trim().length === 0}>
            发送
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function TargetChip(props: {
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
        className={
          props.active
            ? 'rounded-full border border-foreground/25 bg-accent px-3 py-1 text-xs font-medium text-foreground shadow-sm transition-all duration-200'
            : 'rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-all duration-200 hover:bg-accent/80 hover:text-foreground'
        }
    >
      {props.label}
      {props.hint !== undefined && (
        <span className="ml-1 opacity-60">({props.hint})</span>
      )}
    </button>
  );
}
