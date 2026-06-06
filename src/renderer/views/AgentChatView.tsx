/**
 * Direct 1:1 chat with a configured CLI agent (sidebar / config entry).
 * Multica-style: multiple UI threads per agent + CLI `--resume` for Claude.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Bot, Link2, MessageSquarePlus, Send, Unlink, User } from 'lucide-react';
import type { AgentConfig } from '../../shared/types';
import type { CliAgentId } from '../cli-bridge';
import { isCliBridgeAvailable, runCli } from '../cli-bridge';
import { isCliAgent, parseCliAgentId } from '../lib/agent-cli';
import {
  createAgentChatThread,
  getActiveThread,
  listPlatformChatThreads,
  loadAgentChatState,
  saveAgentChatState,
  titleFromFirstUserMessage,
  type AgentChatAgentState,
  type AgentChatMessage,
  type AgentChatThread,
  type PlatformChatThreadRef,
} from '../lib/agent-chat-store';
import { cliPlatformLabel } from '../lib/agent-cli';
import { ClaudeStreamParser } from '../lib/claude-stream-parser';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Spinner } from '../components/ui/spinner';
import { StreamingIndicator } from '../components/StreamingIndicator';
import { Textarea } from '../components/ui/textarea';
import { AssistantMessageContent } from '../components/AssistantMessageContent';
import { PlatformDot } from '../components/TaskCard';
import type { PlannedTask } from '../lib/planned-task';
import {
  consumeQuickAskAgentPending,
  subscribeQuickAskAgentPending,
} from '../lib/quick-ask-pending';
import { cn } from '../lib/utils';

export interface AgentChatViewProps {
  readonly agent: AgentConfig;
  readonly agentConfigs: readonly AgentConfig[];
  readonly onBack: () => void;
  readonly onPinTask?: (task: PlannedTask) => void;
  readonly onDispatchTask?: (task: PlannedTask) => void;
}

let nextMsgId = 1;

function makeMsgId(): string {
  return `msg-${nextMsgId++}-${Date.now().toString(36)}`;
}

export function AgentChatView(props: AgentChatViewProps): JSX.Element {
  const { agent, agentConfigs, onBack, onPinTask, onDispatchTask } = props;
  const cliId = parseCliAgentId(agent.platform);
  const bridgeOk = isCliBridgeAvailable();
  const canChat = cliId !== null && bridgeOk;

  const [chatState, setChatState] = useState<AgentChatAgentState>(() =>
    loadAgentChatState(agent.name),
  );
  const activeThread = getActiveThread(chatState);
  const messages = activeThread?.messages ?? [];

  const [draft, setDraft] = useState('');
  const [addDirs, setAddDirs] = useState<readonly string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [manualSessionId, setManualSessionId] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pendingAutoSubmitRef = useRef<string | null>(null);

  const platformLinks = useMemo(
    () =>
      listPlatformChatThreads(agent.platform, agentConfigs, {
        excludeAgent: agent.name,
        excludeThreadId: activeThread?.id,
      }),
    [activeThread?.id, agent.name, agent.platform, agentConfigs, chatState],
  );

  useEffect(() => {
    let state = loadAgentChatState(agent.name);
    if (state.threads.length === 0) {
      createAgentChatThread(agent.name);
      state = loadAgentChatState(agent.name);
    }
    setChatState(state);
  }, [agent.name]);

  const applyQuickAskPending = useCallback(
    (pending: { agentName: string; text: string; autoSubmit: boolean }): void => {
      if (pending.agentName !== agent.name) return;
      setDraft(pending.text);
      if (pending.autoSubmit) {
        pendingAutoSubmitRef.current = pending.text;
      }
    },
    [agent.name],
  );

  useEffect(() => {
    const pending = consumeQuickAskAgentPending(agent.name);
    if (pending !== null) applyQuickAskPending(pending);
  }, [agent.name, applyQuickAskPending]);

  useEffect(() => subscribeQuickAskAgentPending(applyQuickAskPending), [applyQuickAskPending]);

  useEffect(() => {
    if (
      pendingAutoSubmitRef.current === null ||
      draft !== pendingAutoSubmitRef.current ||
      running ||
      !canChat
    ) {
      return;
    }
    pendingAutoSubmitRef.current = null;
    formRef.current?.requestSubmit();
  }, [draft, running, canChat]);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveAgentChatState(agent.name, chatState);
    }, 250);
    return () => {
      clearTimeout(timer);
      saveAgentChatState(agent.name, chatState);
    };
  }, [agent.name, chatState]);

  const scrollToBottom = useCallback((): void => {
    const el = scrollRef.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
  }, []);

  const selectThread = useCallback((threadId: string): void => {
    setChatState((prev) => ({ ...prev, activeThreadId: threadId }));
    setError(null);
  }, []);

  const handleNewThread = useCallback((): void => {
    createAgentChatThread(agent.name);
    setChatState(loadAgentChatState(agent.name));
    setError(null);
    setDraft('');
    setShowLinkPicker(false);
  }, [agent.name]);

  const patchActiveThread = useCallback(
    (patch: Partial<AgentChatThread> | ((t: AgentChatThread) => AgentChatThread)): void => {
      setChatState((prev) => {
        const id = prev.activeThreadId;
        return {
          ...prev,
          threads: prev.threads.map((t) => {
            if (t.id !== id) return t;
            const next =
              typeof patch === 'function' ? patch(t) : { ...t, ...patch };
            return { ...next, updatedAt: Date.now() };
          }),
        };
      });
    },
    [],
  );

  const handleLinkPlatformSession = useCallback(
    (ref: PlatformChatThreadRef): void => {
      patchActiveThread({
        cliSessionId: ref.cliSessionId,
        linkedFrom: { agentName: ref.agentName, threadId: ref.threadId },
      });
      setShowLinkPicker(false);
    },
    [patchActiveThread],
  );

  const handleManualLink = useCallback((): void => {
    const id = manualSessionId.trim();
    if (id.length === 0) return;
    patchActiveThread({ cliSessionId: id, linkedFrom: undefined });
    setManualSessionId('');
    setShowLinkPicker(false);
  }, [manualSessionId, patchActiveThread]);

  const handleUnlinkSession = useCallback((): void => {
    patchActiveThread({ cliSessionId: undefined, linkedFrom: undefined });
  }, [patchActiveThread]);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const text = draft.trim();
      const thread = getActiveThread(chatState);
      if (text.length === 0 || running || cliId === null || thread === undefined) return;

      const userMsg: AgentChatMessage = { id: makeMsgId(), role: 'user', content: text };
      const prior = thread.messages;
      const history = [...prior, userMsg];

      patchActiveThread({
        messages: history,
        title:
          thread.title === '新对话' && prior.length === 0
            ? titleFromFirstUserMessage(history)
            : thread.title,
      });
      setDraft('');
      setError(null);
      setRunning(true);

      const assistantId = makeMsgId();
      patchActiveThread((t) => ({
        ...t,
        messages: [...t.messages, { id: assistantId, role: 'assistant', content: '' }],
      }));

      let assistantText = '';
      const streamParser = cliId === 'claude' ? new ClaudeStreamParser() : null;
      const { prompt, sessionId } = buildCliRequest(cliId, thread, prior, text);

      try {
        const result = await runCli({
          id: cliId,
          prompt,
          sessionId,
          addDirs: addDirs.length > 0 ? addDirs : undefined,
          model: agent.api.model.length > 0 ? agent.api.model : undefined,
          systemPrompt:
            agent.persona.systemPrompt.length > 0
              ? agent.persona.systemPrompt
              : `You are ${agent.name}, a helpful agent assistant. Reply in plain language only — no JSON, no tool calls.`,
          onChunk: (kind, chunk) => {
            if (kind !== 'stdout') return;
            if (streamParser !== null) {
              assistantText = streamParser.push(chunk);
            } else {
              assistantText += chunk;
            }
            patchActiveThread((t) => ({
              ...t,
              messages: t.messages.map((m) =>
                m.id === assistantId ? { ...m, content: assistantText } : m,
              ),
            }));
            scrollToBottom();
          },
        });

        if (streamParser !== null) {
          assistantText = streamParser.flush();
          patchActiveThread((t) => ({
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantId ? { ...m, content: assistantText || '（无输出）' } : m,
            ),
          }));
        }

        const failed = result.exitCode !== 0;
        const nextCliSessionId = resolveNextCliSessionId(
          cliId,
          thread.cliSessionId,
          sessionId,
          streamParser,
          failed,
        );

        if (result.exitCode !== 0) {
          const failText =
            assistantText.trim().length > 0
              ? assistantText
              : result.stderr.trim() || `CLI 退出码 ${result.exitCode ?? 'null'}`;
          patchActiveThread((t) => ({
            ...t,
            cliSessionId: nextCliSessionId,
            messages: t.messages.map((m) =>
              m.id === assistantId ? { ...m, content: failText } : m,
            ),
          }));
          setError(result.stderr.trim() || `退出码 ${result.exitCode ?? 'null'}`);
        } else {
          if (assistantText.trim().length === 0) {
            patchActiveThread((t) => ({
              ...t,
              cliSessionId: nextCliSessionId,
              messages: t.messages.map((m) =>
                m.id === assistantId ? { ...m, content: '（无输出）' } : m,
              ),
            }));
          } else if (nextCliSessionId !== thread.cliSessionId) {
            patchActiveThread({ cliSessionId: nextCliSessionId });
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        patchActiveThread((t) => ({
          ...t,
          messages: t.messages.map((m) =>
            m.id === assistantId ? { ...m, content: `错误：${message}` } : m,
          ),
        }));
        setError(message);
      } finally {
        setRunning(false);
        scrollToBottom();
      }
    },
    [agent, addDirs, chatState, cliId, draft, patchActiveThread, running, scrollToBottom],
  );

  const handleFileDrop = useCallback((event: React.DragEvent): void => {
    event.preventDefault();
    const paths: string[] = [];
    for (const file of event.dataTransfer.files) {
      const p = (file as File & { path?: string }).path;
      if (p !== undefined && p.length > 0) paths.push(p);
    }
    if (paths.length === 0) return;
    setAddDirs((prev) => [...new Set([...prev, ...paths.map((p) => pathDir(p))])]);
    const block = paths.map((p) => `@${p}`).join('\n');
    setDraft((prev) => (prev.trim().length > 0 ? `${prev}\n\n${block}` : block));
  }, []);

  return (
    <div
      className="mx-auto flex h-full max-w-4xl flex-col gap-4"
      data-testid="agent-chat-view"
    >
      <header className="flex items-start gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} data-testid="agent-chat-back">
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <PlatformDot platform={agent.platform} className="h-2.5 w-2.5" />
            {agent.name || '智能体'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {agent.persona.description || agent.platform}
            {activeThread?.cliSessionId !== undefined && (
              <span className="ml-2 font-mono text-[10px] opacity-60">
                session {activeThread.cliSessionId.slice(0, 8)}…
                {activeThread.linkedFrom !== undefined && (
                  <span className="ml-1 font-sans">
                    · 链接自 {activeThread.linkedFrom.agentName}
                  </span>
                )}
              </span>
            )}
          </p>
        </div>
      </header>

      {!isCliAgent(agent) && (
        <Card className="border-dashed p-4 text-sm text-muted-foreground">
          仅支持 <code className="font-mono text-xs">cli:*</code> 平台的本机智能体直接聊天。
        </Card>
      )}

      {isCliAgent(agent) && !bridgeOk && (
        <Card className="border-dashed p-4 text-sm text-muted-foreground">
          请在 Electron 桌面应用中运行（<code className="font-mono text-xs">npm run dev</code>
          ），以启用本机 CLI 聊天。
        </Card>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        <Card
          className="asf-glass flex w-44 shrink-0 flex-col gap-1 overflow-hidden p-2"
          data-testid="agent-chat-threads"
        >
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start gap-1.5 text-xs"
            onClick={handleNewThread}
            disabled={running}
            data-testid="agent-chat-new-thread"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            新会话
          </Button>
          {cliId !== null && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-1.5 text-xs"
              onClick={() => setShowLinkPicker((v) => !v)}
              disabled={running}
              data-testid="agent-chat-link-session"
            >
              <Link2 className="h-3.5 w-3.5" />
              链接平台会话
            </Button>
          )}
          {showLinkPicker && cliId !== null && (
            <div
              className="mb-1 rounded-md border bg-muted/30 p-2 text-[11px]"
              data-testid="agent-chat-link-picker"
            >
              <p className="mb-1.5 text-muted-foreground">
                {cliPlatformLabel(agent.platform)} 上可续聊的会话：
              </p>
              {platformLinks.length === 0 ? (
                <p className="text-muted-foreground">暂无其它已绑定 session 的会话。</p>
              ) : (
                <ul className="mb-2 flex max-h-32 flex-col gap-0.5 overflow-y-auto">
                  {platformLinks.map((ref) => (
                    <li key={`${ref.agentName}-${ref.threadId}`}>
                      <button
                        type="button"
                        className="w-full rounded px-1.5 py-1 text-left hover:bg-accent"
                        onClick={() => handleLinkPlatformSession(ref)}
                      >
                        <span className="font-medium">{ref.agentName}</span>
                        <span className="text-muted-foreground"> · {ref.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-1">
                <input
                  type="text"
                  value={manualSessionId}
                  onChange={(e) => setManualSessionId(e.target.value)}
                  placeholder="或粘贴 CLI session id"
                  className="min-w-0 flex-1 rounded border bg-background px-2 py-1 text-[11px]"
                  data-testid="agent-chat-manual-session-id"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 shrink-0 px-2 text-[10px]"
                  onClick={handleManualLink}
                  disabled={manualSessionId.trim().length === 0}
                >
                  绑定
                </Button>
              </div>
            </div>
          )}
          {activeThread?.linkedFrom !== undefined && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-1.5 text-xs text-muted-foreground"
              onClick={handleUnlinkSession}
              disabled={running}
              data-testid="agent-chat-unlink-session"
            >
              <Unlink className="h-3.5 w-3.5" />
              取消链接
            </Button>
          )}
          <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
            {chatState.threads.map((thread) => (
              <button
                key={thread.id}
                type="button"
                className={cn(
                  'mb-0.5 w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                  thread.id === chatState.activeThreadId
                    ? 'bg-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60',
                )}
                onClick={() => selectThread(thread.id)}
                data-testid={`agent-chat-thread-${thread.id}`}
              >
                <span className="line-clamp-2">{thread.title}</span>
              </button>
            ))}
          </div>
        </Card>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <Card
            ref={scrollRef}
            className="asf-glass flex min-h-[320px] flex-1 flex-col gap-3 overflow-y-auto p-4"
            data-testid="agent-chat-messages"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
          >
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
                <Bot className="h-8 w-8 opacity-40" />
                <p>向 {agent.name || '智能体'} 发送消息开始对话。</p>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <ChatBubble
                  key={msg.id}
                  message={msg}
                  agentName={agent.name}
                  agentPlatform={agent.platform}
                  onPinTask={onPinTask}
                  onDispatchTask={onDispatchTask}
                  animateIndex={idx}
                />
              ))
            )}
            {running && <StreamingIndicator label="正在思考…" />}
          </Card>

          <form
            ref={formRef}
            onSubmit={handleSubmit}
            className="flex flex-col gap-2"
            data-testid="agent-chat-form"
          >
            {addDirs.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                已附加目录：{addDirs.map((d) => d.split(/[/\\]/).pop()).join(', ')}
              </p>
            )}
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`给 ${agent.name || '智能体'} 发消息…`}
              rows={2}
              disabled={!canChat || running}
              data-testid="agent-chat-input"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="flex items-center justify-between gap-2">
              {error !== null && (
                <span role="alert" className="text-xs text-destructive">
                  {error}
                </span>
              )}
              <span className="flex-1" />
              <Button type="submit" disabled={!canChat || running || draft.trim().length === 0}>
                {running ? (
                  <Spinner className="mr-1 h-3.5 w-3.5" />
                ) : (
                  <Send className="mr-1 h-3.5 w-3.5" />
                )}
                发送
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function ChatBubble(props: {
  readonly message: AgentChatMessage;
  readonly agentName: string;
  readonly agentPlatform?: string;
  readonly onPinTask?: (task: PlannedTask) => void;
  readonly onDispatchTask?: (task: PlannedTask) => void;
  readonly animateIndex?: number;
}): JSX.Element {
  const { message, agentName, agentPlatform, onPinTask, onDispatchTask, animateIndex = 0 } =
    props;
  const isUser = message.role === 'user';
  const stagger =
    animateIndex === 0
      ? 'asf-stagger-1'
      : animateIndex === 1
        ? 'asf-stagger-2'
        : animateIndex === 2
          ? 'asf-stagger-3'
          : 'asf-stagger-4';

  return (
    <div
      className={cn('flex gap-2 asf-animate-in', stagger, isUser ? 'flex-row-reverse' : 'flex-row')}
      data-testid={`agent-chat-bubble-${message.role}`}
    >
      <span
        className={cn(
          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-muted',
        )}
        aria-hidden
      >
        {isUser ? (
          <User className="h-3.5 w-3.5" />
        ) : (
          <PlatformDot platform={agentPlatform} className="h-3 w-3" />
        )}
      </span>
      <div
        className={cn(
          'max-w-[85%] rounded-lg border px-3 py-2 text-sm leading-relaxed',
          isUser ? 'bg-muted/80' : 'bg-muted/40',
        )}
      >
        {!isUser && (
          <p className="mb-1 text-[10px] font-medium text-muted-foreground">{agentName}</p>
        )}
        {isUser ? (
          <p className="m-0 whitespace-pre-wrap break-words">{message.content || '…'}</p>
        ) : (
          <AssistantMessageContent
            content={message.content || '…'}
            defaultPlatform={agentPlatform}
            onPinTask={onPinTask}
            onDispatchTask={onDispatchTask}
          />
        )}
      </div>
    </div>
  );
}

function pathDir(filePath: string): string {
  const sep = filePath.includes('\\') ? '\\' : '/';
  const idx = filePath.lastIndexOf(sep);
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

function buildPromptWithHistory(
  prior: readonly AgentChatMessage[],
  userMessage: string,
): string {
  if (prior.length === 0) return userMessage;
  const lines: string[] = ['Continue this conversation.'];
  for (const m of prior) {
    lines.push(`${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
  }
  lines.push(`User: ${userMessage}`);
  return lines.join('\n\n');
}

function openclawThreadSessionId(thread: AgentChatThread): string {
  return thread.cliSessionId ?? `asf-thread-${thread.id}`;
}

/** Multica-style: resume native CLI session when bound; else fall back to prompt history. */
function buildCliRequest(
  cliId: CliAgentId,
  thread: AgentChatThread,
  prior: readonly AgentChatMessage[],
  userMessage: string,
): { prompt: string; sessionId?: string } {
  const resumeId = thread.cliSessionId;

  if (cliId === 'claude' && resumeId !== undefined && resumeId.length > 0) {
    return { prompt: userMessage, sessionId: resumeId };
  }

  if (cliId === 'openclaw') {
    const sessionId = openclawThreadSessionId(thread);
    if (resumeId !== undefined && resumeId.length > 0) {
      return { prompt: userMessage, sessionId };
    }
    return {
      prompt: buildPromptWithHistory(prior, userMessage),
      sessionId,
    };
  }

  return { prompt: buildPromptWithHistory(prior, userMessage) };
}

function resolveNextCliSessionId(
  cliId: CliAgentId,
  previous: string | undefined,
  requested: string | undefined,
  streamParser: ClaudeStreamParser | null,
  failed: boolean,
): string | undefined {
  if (cliId === 'claude' && streamParser !== null) {
    return streamParser.resolveSessionId(previous ?? requested, failed);
  }
  if (cliId === 'openclaw' && requested !== undefined && requested.length > 0) {
    return requested;
  }
  return previous;
}
