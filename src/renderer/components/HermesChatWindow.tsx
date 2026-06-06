/**
 * HermesPet-style assistant chat — lives in the separate chat BrowserWindow.
 */

import type { AgentConfig } from '../../shared/types';
import { hideChatWindow, openStudioNav } from '../lib/desktop-bridge';
import { HermesPetChatShell } from './hermes/HermesPetChatShell';

export interface HermesChatWindowProps {
  readonly agentConfigs: readonly AgentConfig[];
}

export function HermesChatWindow({ agentConfigs }: HermesChatWindowProps): JSX.Element {
  return (
    <div
      className="hermes-chat-root flex h-full min-h-0 flex-col p-2"
      data-testid="hermes-chat-window"
    >
      <HermesPetChatShell
        mode="window"
        agentConfigs={agentConfigs}
        onOpenSettings={() => openStudioNav('settings')}
        onCollapse={() => hideChatWindow()}
      />
    </div>
  );
}
