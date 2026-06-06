import { History, MessageSquare, Plus, Settings, X } from 'lucide-react';
import type { AssistantThread } from '../../../shared/assistant-types';
import { ASSISTANT_MAX_SLOTS } from '../../../shared/assistant-types';
import { cn } from '../../lib/utils';
import { HermesPetToolbarIcon } from './HermesPetToolbarIcon';

export type HermesPetTabBarMode = 'window' | 'studio';

export interface HermesPetTabBarProps {
  readonly threads: readonly AssistantThread[];
  readonly activeSlot: number;
  readonly showHistory: boolean;
  readonly mode?: HermesPetTabBarMode;
  readonly onSelectSlot: (slot: number) => void;
  readonly onNewChat: () => void;
  readonly onToggleHistory: () => void;
  readonly onOpenSettings: () => void;
  readonly onCollapse: () => void;
}

export function HermesPetTabBar(props: HermesPetTabBarProps): JSX.Element {
  const {
    threads,
    activeSlot,
    showHistory,
    mode = 'window',
    onSelectSlot,
    onNewChat,
    onToggleHistory,
    onOpenSettings,
    onCollapse,
  } = props;

  const visibleTabs = [...threads]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, ASSISTANT_MAX_SLOTS);

  return (
    <header
      className={
        mode === 'window'
          ? 'hermes-island-drag flex items-center gap-1.5 border-b border-white/40 px-2.5 py-2'
          : 'flex items-center gap-1.5 border-b border-white/40 px-2.5 py-2'
      }
    >
      <div
        className={
          mode === 'window'
            ? 'hermes-island-no-drag flex min-w-0 flex-1 items-center gap-1 overflow-x-auto'
            : 'flex min-w-0 flex-1 items-center gap-1 overflow-x-auto'
        }
      >
        {visibleTabs.length === 0 ? (
          <span className="hermes-pet-tab hermes-pet-tab-active">
            <MessageSquare className="h-3 w-3 shrink-0" />
            新对话
          </span>
        ) : (
          visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={cn(
                'hermes-pet-tab shrink-0',
                t.slotIndex === activeSlot && 'hermes-pet-tab-active',
              )}
              onClick={() => onSelectSlot(t.slotIndex)}
              title={t.title}
            >
              <MessageSquare className="h-3 w-3 shrink-0" />
              <span className="truncate">{t.title || '新对话'}</span>
            </button>
          ))
        )}
        <button
          type="button"
          className="hermes-pet-tab shrink-0 px-2"
          aria-label="新建对话"
          onClick={onNewChat}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div
        className={
          mode === 'window'
            ? 'hermes-island-no-drag flex shrink-0 items-center gap-0.5'
            : 'flex shrink-0 items-center gap-0.5'
        }
      >
        <HermesPetToolbarIcon label="历史" onClick={onToggleHistory} active={showHistory}>
          <History className="h-3.5 w-3.5" />
        </HermesPetToolbarIcon>
        <HermesPetToolbarIcon label="设置" onClick={onOpenSettings}>
          <Settings className="h-3.5 w-3.5" />
        </HermesPetToolbarIcon>
        {mode === 'window' && (
          <HermesPetToolbarIcon label="收起" onClick={onCollapse}>
            <X className="h-3.5 w-3.5" />
          </HermesPetToolbarIcon>
        )}
      </div>
    </header>
  );
}
