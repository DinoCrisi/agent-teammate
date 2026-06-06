import { Pin } from 'lucide-react';
import type { AssistantMessage, AssistantThreadStatus } from '../../../shared/assistant-types';
import { AssistantMessageContent } from '../AssistantMessageContent';
import { cn } from '../../lib/utils';

export interface HermesPetMessageListProps {
  readonly messages: readonly AssistantMessage[];
  readonly status?: AssistantThreadStatus;
  readonly engineLabel?: string;
  readonly onChoiceSelect?: (choice: string) => void;
  readonly onPinMessage?: (content: string) => void;
}

export function HermesPetMessageList(props: HermesPetMessageListProps): JSX.Element {
  const { messages, status, onChoiceSelect, onPinMessage } = props;

  if (messages.length === 0 && status !== 'streaming') {
    return (
      <p className="py-4 text-center text-sm text-muted-foreground">说说你想做什么…</p>
    );
  }

  return (
    <ul className="flex flex-col gap-3 pb-2">
      {messages.map((m) => (
        <li
          key={m.id}
          className={cn(
            'max-w-[92%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed',
            m.role === 'user'
              ? 'ml-auto bg-[oklch(0.55_0.18_255)] text-white'
              : 'mr-auto bg-white/55 text-foreground/90',
          )}
        >
          {m.role === 'assistant' ? (
            <div className="group relative">
              <AssistantMessageContent
                content={m.content}
                onChoiceSelect={onChoiceSelect}
              />
              {onPinMessage !== undefined && m.content.trim().length > 0 && (
                <button
                  type="button"
                  className="absolute -right-1 -top-1 rounded-full bg-white/70 p-1 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                  aria-label="Pin 此回复"
                  onClick={() => onPinMessage(m.content)}
                >
                  <Pin className="h-3 w-3 text-violet-600" />
                </button>
              )}
            </div>
          ) : (
            m.content
          )}
        </li>
      ))}
      {status === 'streaming' && messages.at(-1)?.role !== 'assistant' && (
        <li className="mr-auto rounded-2xl bg-white/55 px-3 py-2 text-[13px] text-muted-foreground">
          正在生成…
        </li>
      )}
    </ul>
  );
}
