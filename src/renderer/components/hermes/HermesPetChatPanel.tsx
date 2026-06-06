/**
 * Reusable HermesPet chat column — messages, hero, input bound to assistant-store.
 */

import type { AgentConfig } from '../../../shared/types';
import { useAssistantChat } from '../../lib/use-assistant-chat';
import { HermesPetHero } from './HermesPetHero';
import { HermesPetInputBar } from './HermesPetInputBar';
import { HermesPetMessageList } from './HermesPetMessageList';

export interface HermesPetChatPanelProps {
  readonly agentConfigs: readonly AgentConfig[];
  readonly compact?: boolean;
  readonly inputTestId?: string;
}

export function HermesPetChatPanel(props: HermesPetChatPanelProps): JSX.Element {
  const { agentConfigs, compact = false, inputTestId = 'hermes-chat-input' } = props;
  const chat = useAssistantChat({ agentConfigs });
  const { activeThread, draft, setDraft } = chat;
  const hasMessages = (activeThread?.messages.length ?? 0) > 0;
  const showHero = !hasMessages;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-testid="hermes-chat-panel"
    >
      <div className={`min-h-0 flex-1 overflow-y-auto ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}>
        {showHero ? (
          <HermesPetHero
            onQuickAction={(prompt) => {
              if (draft.length === 0) setDraft(prompt);
            }}
          />
        ) : (
          <HermesPetMessageList
            messages={activeThread?.messages ?? []}
            status={activeThread?.status}
          />
        )}
      </div>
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
    </div>
  );
}
