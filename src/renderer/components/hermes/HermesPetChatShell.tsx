/**
 * Full HermesPet chat surface — header strip, tabs, hero/messages/history, input.
 * Used by floating chat window and studio assistant view.
 */

import { useEffect, useState } from 'react';
import type { AgentConfig } from '../../../shared/types';
import { ASSISTANT_MAX_SLOTS } from '../../../shared/assistant-types';
import { onChatOpen } from '../../lib/desktop-bridge';
import { setAssistantActiveSlot, useAssistantStore } from '../../lib/assistant-bridge';
import { useAssistantRuntime } from '../../lib/assistant-runtime-bridge';
import { useAssistantChat } from '../../lib/use-assistant-chat';
import { HermesPetHeaderStrip } from './HermesPetHeaderStrip';
import { HermesPetHero } from './HermesPetHero';
import { HermesPetHistoryPanel } from './HermesPetHistoryPanel';
import { HermesPetInputBar } from './HermesPetInputBar';
import { HermesPetMessageList } from './HermesPetMessageList';
import { HermesPetTabBar } from './HermesPetTabBar';
import { usePermissionUi } from '../../lib/permission-bridge';

export type HermesPetChatShellMode = 'window' | 'studio';

export interface HermesPetChatShellProps {
  readonly agentConfigs: readonly AgentConfig[];
  readonly mode?: HermesPetChatShellMode;
  readonly onOpenSettings?: () => void;
  readonly onCollapse?: () => void;
  readonly inputTestId?: string;
}

export function HermesPetChatShell(props: HermesPetChatShellProps): JSX.Element {
  const {
    agentConfigs,
    mode = 'window',
    onOpenSettings,
    onCollapse,
    inputTestId = mode === 'studio' ? 'studio-assistant-input' : 'hermes-chat-input',
  } = props;

  const { threads, activeSlot } = useAssistantStore();
  const runtime = useAssistantRuntime();
  const chat = useAssistantChat({ agentConfigs });
  const { setDraft: setChatDraft, activeThread } = chat;
  const permissionUi = usePermissionUi();
  const [showHistory, setShowHistory] = useState(false);
  const [screenshotPreview, setScreenshotPreview] = useState<{
    path: string;
    width: number;
    height: number;
    ocrText?: string;
  } | null>(null);

  const hasMessages = (activeThread?.messages.length ?? 0) > 0;
  const showHero = !hasMessages && !showHistory;

  useEffect(() => {
    if (mode !== 'window') return;
    return onChatOpen((payload) => {
      setShowHistory(false);
      const ctx = payload.contextText.trim();
      if (ctx.length > 0) setChatDraft(ctx);
      if (payload.screenshotPath !== undefined && payload.screenshotPath.length > 0) {
        setScreenshotPreview({
          path: payload.screenshotPath,
          width: payload.screenshotWidth ?? 0,
          height: payload.screenshotHeight ?? 0,
          ocrText: payload.ocrText,
        });
      } else {
        setScreenshotPreview(null);
      }
    });
  }, [mode, setChatDraft]);

  useEffect(() => {
    if (mode !== 'window') return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.ctrlKey && e.key >= '1' && e.key <= '8') {
        void setAssistantActiveSlot(Number.parseInt(e.key, 10) - 1);
      }
      if (e.key === 'Escape') {
        if (showHistory) setShowHistory(false);
        else onCollapse?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onCollapse, showHistory]);

  const handleNewChat = (): void => {
    const used = new Set(threads.map((t) => t.slotIndex));
    for (let i = 0; i < ASSISTANT_MAX_SLOTS; i++) {
      if (!used.has(i)) {
        void setAssistantActiveSlot(i);
        break;
      }
    }
    setShowHistory(false);
    chat.setDraft('');
  };

  return (
    <div
      className="hermes-pet-window flex min-h-0 flex-1 flex-col overflow-hidden"
      data-testid={mode === 'studio' ? 'studio-assistant-shell' : 'hermes-chat-panel'}
    >
      <HermesPetHeaderStrip
        runtime={runtime}
        engineLabel={chat.engineLabel}
        poolRunning={chat.poolRunning}
        threadStreaming={activeThread?.status === 'streaming'}
        draggable={mode === 'window'}
        permission={permissionUi.permission}
        question={permissionUi.question}
      />
      <HermesPetTabBar
        mode={mode}
        threads={threads}
        activeSlot={activeSlot}
        showHistory={showHistory}
        onSelectSlot={(slot) => void setAssistantActiveSlot(slot)}
        onNewChat={handleNewChat}
        onToggleHistory={() => setShowHistory((v) => !v)}
        onOpenSettings={() => onOpenSettings?.()}
        onCollapse={() => onCollapse?.()}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {showHistory ? (
          <HermesPetHistoryPanel
            threads={threads}
            activeSlot={activeSlot}
            onSelect={(slot) => {
              void setAssistantActiveSlot(slot);
              setShowHistory(false);
            }}
          />
        ) : showHero ? (
          <HermesPetHero
            onQuickAction={(prompt) => {
              if (chat.draft.length === 0) setChatDraft(prompt);
            }}
          />
        ) : (
          <>
            {screenshotPreview !== null && (
              <div
                className="mb-3 overflow-hidden rounded-xl border border-white/50 bg-white/40 p-2"
                data-testid="chat-screenshot-preview"
              >
                <img
                  src={`file://${screenshotPreview.path.replace(/\\/g, '/')}`}
                  alt="截图预览"
                  className="max-h-36 w-full rounded-lg object-contain"
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  截图 {screenshotPreview.width}×{screenshotPreview.height}
                  {screenshotPreview.ocrText !== undefined &&
                    screenshotPreview.ocrText.length > 0 &&
                    ' · 已 OCR'}
                </p>
                {screenshotPreview.ocrText !== undefined &&
                  screenshotPreview.ocrText.length > 0 && (
                    <p className="mt-1 line-clamp-3 text-[10px] leading-relaxed text-muted-foreground/90">
                      {screenshotPreview.ocrText.slice(0, 280)}
                    </p>
                  )}
              </div>
            )}
            <HermesPetMessageList
              messages={activeThread?.messages ?? []}
              status={activeThread?.status}
              engineLabel={chat.engineLabel}
              onChoiceSelect={(choice) => setChatDraft(choice)}
              onPinMessage={(content) =>
                void import('../../lib/pin-bridge').then(({ pinContent }) =>
                  pinContent({ content, modeLabel: chat.engineLabel }),
                )
              }
            />
          </>
        )}
      </div>

      {!showHistory && (
        <HermesPetInputBar
          draft={chat.draft}
          engineLabel={chat.engineLabel}
          engineOptions={chat.engineOptions}
          onDraftChange={chat.setDraft}
          onEngineChange={chat.setEngineLabel}
          onSubmit={() => void chat.handleSubmit()}
          submitting={chat.submitting}
          error={chat.error}
          messageCount={activeThread?.messages.length ?? 0}
          inputTestId={inputTestId}
        />
      )}
    </div>
  );
}
