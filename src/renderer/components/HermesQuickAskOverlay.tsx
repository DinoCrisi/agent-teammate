/**
 * HermesPet QuickAskWindow — Spotlight-style overlay with streaming answer.
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, Copy, Pin, Sparkles, X } from 'lucide-react';
import { pinContent } from '../lib/pin-bridge';
import type { AgentConfig } from '../../shared/types';
import {
  closeQuickAskShell,
  onQuickAskOpen,
  openAssistantChat,
  setQuickAskPinned,
} from '../lib/desktop-bridge';
import { detectCli, isCliBridgeAvailable, runCli, type CliAgentId } from '../cli-bridge';
import { isCliAgent, parseCliAgentId } from '../lib/agent-cli';
import { cn } from '../lib/utils';

export interface HermesQuickAskOverlayProps {
  readonly agentConfigs: readonly AgentConfig[];
}

export function HermesQuickAskOverlay({ agentConfigs }: HermesQuickAskOverlayProps): JSX.Element {
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [engineId, setEngineId] = useState<CliAgentId | null>(null);

  const cliAgents = useMemo(
    () => agentConfigs.filter((a) => isCliAgent(a) && a.name.length > 0),
    [agentConfigs],
  );

  useEffect(() => {
    return onQuickAskOpen((payload) => {
      setError(null);
      setAnswer('');
      if (payload.contextText.length > 0) {
        setDraft((prev) =>
          prev.trim().length > 0 ? prev : `关于以下内容：\n\n${payload.contextText}`,
        );
      }
    });
  }, []);

  useEffect(() => {
    if (!isCliBridgeAvailable()) return;
    void detectCli().then((list) => {
      const first = list.find((a) => a.available);
      if (first !== undefined) setEngineId(first.id);
    });
  }, []);

  const close = useCallback((): void => {
    closeQuickAskShell();
  }, []);

  const expanded = answer.length > 0 || streaming || error !== null;

  useEffect(() => {
    setQuickAskPinned(expanded);
  }, [expanded]);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const text = draft.trim();
      if (text.length === 0 || streaming) return;
      if (engineId === null) {
        setError('未检测到可用 CLI，请在设置中配置智能体。');
        return;
      }
      setError(null);
      setAnswer('');
      setStreaming(true);
      let accumulated = '';
      try {
        const result = await runCli({
          id: engineId,
          prompt: text,
          onChunk: (_kind, chunk) => {
            accumulated += chunk;
            setAnswer(accumulated);
          },
        });
        if (accumulated.length === 0 && result.stdout.trim().length > 0) {
          setAnswer(result.stdout.trim());
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setStreaming(false);
      }
    },
    [draft, engineId, streaming],
  );

  const migrateToChat = useCallback((): void => {
    const text = [draft.trim(), answer.trim()].filter((s) => s.length > 0).join('\n\n');
    openAssistantChat(text);
    close();
  }, [answer, close, draft]);

  const handlePinAnswer = useCallback((): void => {
    if (answer.trim().length === 0) return;
    void pinContent({
      content: answer.trim(),
      modeLabel: engineId ?? 'Quick Ask',
      title: draft.trim().slice(0, 48) || 'Quick Ask',
    });
  }, [answer, draft, engineId]);

  return (
    <div
      className="flex min-h-0 w-full flex-col items-center justify-start pt-2"
      data-testid="hermes-quick-ask-overlay"
    >
      <div
        className={cn(
          'hermes-pet-window w-[min(680px,calc(100vw-32px))] overflow-hidden transition-all duration-300',
          expanded ? 'min-h-[200px]' : 'min-h-[80px]',
        )}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
          <div className="flex items-center gap-2 border-b border-white/40 px-3 py-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-orange-500/90" />
            <input
              className="hermes-island-no-drag min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="有什么可以帮你的？"
              autoFocus
              data-testid="quick-ask-input"
            />
            <button
              type="button"
              className="hermes-island-no-drag rounded-full p-1 text-muted-foreground hover:bg-white/40"
              onClick={close}
              aria-label="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {cliAgents.length > 0 && (
            <div className="hermes-island-no-drag flex flex-wrap gap-1 border-b border-white/25 px-3 py-1.5">
              {cliAgents.map((a) => {
                const id = parseCliAgentId(a.platform);
                if (id === null) return null;
                const active = engineId === id;
                return (
                  <button
                    key={a.name}
                    type="button"
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px]',
                      active ? 'bg-violet-200/80 font-medium' : 'text-muted-foreground hover:bg-white/40',
                    )}
                    onClick={() => setEngineId(id as CliAgentId)}
                  >
                    {a.name.replace(/^@/, '')}
                  </button>
                );
              })}
            </div>
          )}

          {expanded && (
            <div className="hermes-island-no-drag max-h-[320px] overflow-y-auto px-4 py-3 text-[13px] leading-relaxed">
              {streaming && answer.length === 0 && (
                <p className="text-muted-foreground">思考中…</p>
              )}
              {answer.length > 0 && (
                <p className="m-0 whitespace-pre-wrap break-words text-foreground/90">{answer}</p>
              )}
              {error !== null && (
                <p className="text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}

          <div className="hermes-island-no-drag flex items-center justify-end gap-2 border-t border-white/30 px-3 py-2">
            {answer.length > 0 && (
              <>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-white/40"
                  onClick={() => void navigator.clipboard.writeText(answer)}
                >
                  <Copy className="h-3 w-3" />
                  复制
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-white/40"
                  onClick={() => void handlePinAnswer()}
                >
                  <Pin className="h-3 w-3" />
                  Pin
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-white/40"
                  onClick={migrateToChat}
                >
                  <ArrowUpRight className="h-3 w-3" />
                  在聊天窗打开
                </button>
              </>
            )}
            <button
              type="submit"
              disabled={draft.trim().length === 0 || streaming}
              className="rounded-full bg-[oklch(0.55_0.18_255)] px-3 py-1 text-[11px] font-medium text-white disabled:opacity-50"
            >
              {streaming ? '生成中…' : '发送'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
