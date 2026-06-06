/**
 * Studio assistant — full HermesPet chat surface (same as floating chat window).
 */

import type { AgentConfig } from '../../shared/types';
import { HermesPetChatShell } from '../components/hermes/HermesPetChatShell';

export interface AssistantThreadsViewProps {
  readonly agentConfigs: readonly AgentConfig[];
  readonly onOpenSettings?: () => void;
}

export function AssistantThreadsView(props: AssistantThreadsViewProps): JSX.Element {
  const { agentConfigs, onOpenSettings } = props;

  return (
    <div
      className="hermes-studio-assistant-root flex h-full min-h-0 flex-col"
      data-testid="assistant-threads-view"
    >
      <HermesPetChatShell
        mode="studio"
        agentConfigs={agentConfigs}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
}
