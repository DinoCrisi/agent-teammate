/**
 * HermesPet-style split workspace — notes editor + assistant chat panel.
 */

import { useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import type { AgentConfig } from '../../shared/types';
import { HermesPetChatPanel } from '../components/hermes/HermesPetChatPanel';
import { HermesPetHistoryPanel } from '../components/hermes/HermesPetHistoryPanel';
import { ResizableSplitPane } from '../components/hermes/ResizableSplitPane';
import { setAssistantActiveSlot, useAssistantStore } from '../lib/assistant-bridge';

const NOTE_STORAGE_KEY = 'asf-workspace-note';

export interface WorkspaceViewProps {
  readonly agentConfigs: readonly AgentConfig[];
}

export function WorkspaceView({ agentConfigs }: WorkspaceViewProps): JSX.Element {
  const { threads, activeSlot } = useAssistantStore();
  const [note, setNote] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    try {
      setNote(window.localStorage.getItem(NOTE_STORAGE_KEY) ?? '');
    } catch {
      setNote('');
    }
  }, []);

  const persistNote = useCallback((value: string): void => {
    setNote(value);
    try {
      window.localStorage.setItem(NOTE_STORAGE_KEY, value);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const leftPane = (
    <section className="flex h-full min-h-0 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-white/30 px-4">
        <FileText className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-[13px] font-medium">笔记</span>
      </header>
      <textarea
        value={note}
        onChange={(e) => persistNote(e.target.value)}
        placeholder="在此记录想法、待办或上下文…"
        className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
        data-testid="workspace-note-editor"
      />
    </section>
  );

  const rightPane = (
    <section className="flex h-full min-h-0 flex-col bg-white/15">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-white/30 px-3">
        <span className="text-[13px] font-medium">助手</span>
        <button
          type="button"
          className="hermes-pet-tab px-2.5 py-1 text-[11px]"
          onClick={() => setShowHistory((v) => !v)}
          data-testid="workspace-toggle-history"
        >
          {showHistory ? '返回对话' : '历史'}
        </button>
      </header>

      {showHistory ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <HermesPetHistoryPanel
            threads={threads}
            activeSlot={activeSlot}
            onSelect={(slot) => {
              void setAssistantActiveSlot(slot);
              setShowHistory(false);
            }}
          />
        </div>
      ) : (
        <HermesPetChatPanel agentConfigs={agentConfigs} compact inputTestId="workspace-chat-input" />
      )}
    </section>
  );

  return (
    <div
      className="hermes-pet-window hermes-studio-card flex h-full min-h-0 flex-col overflow-hidden"
      data-testid="workspace-view"
    >
      <div className="hidden min-h-0 flex-1 lg:flex">
        <ResizableSplitPane
          storageKey="asf-workspace-split-width"
          defaultRightWidth={400}
          left={leftPane}
          right={rightPane}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
        {leftPane}
        <div className="border-t border-white/30">{rightPane}</div>
      </div>
    </div>
  );
}
