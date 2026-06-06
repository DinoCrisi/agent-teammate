/**
 * `<MentionChannel>` — UI input that lets the user inject `@<AgentName>`
 * messages into a running Swarm Session.
 *
 * Validates: Requirements 4.1, 4.2, 4.4
 */

import { useState, type FormEvent } from 'react';
import { AtSign, Send } from 'lucide-react';
import type { MessageBus } from '../../message-bus';
import type { SwarmSession } from '../../shared/types';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';

export interface MentionChannelProps {
  readonly session: SwarmSession;
  readonly bus: MessageBus;
}

const MENTION_PATTERN = /^@([A-Za-z0-9_-]+)\s*([\s\S]*)$/;

interface ParsedMention {
  readonly target: string;
  readonly content: string;
}

function parseMentionDraft(draft: string): ParsedMention | null {
  const trimmed = draft.trim();
  if (trimmed.length === 0) return null;
  const match = MENTION_PATTERN.exec(trimmed);
  if (match === null) return null;
  const name = match[1];
  if (name === undefined || name.length === 0) return null;
  return { target: `@${name}`, content: match[2] ?? '' };
}

export function MentionChannel(props: MentionChannelProps): JSX.Element | null {
  const { session, bus } = props;
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (session.status === 'delivered') return null;

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setError(null);
    const parsed = parseMentionDraft(draft);
    if (parsed === null) {
      setError('消息必须以 @<智能体名称> 开头。');
      return;
    }
    const result = bus.mention(parsed.target, parsed.content, session.id);
    if (!result.ok) {
      setError(`当前会话中找不到智能体 ${result.error.target}。`);
      return;
    }
    setDraft('');
  };

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <AtSign className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          @ 频道
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        向某个工作中的智能体追加指令
      </p>
      <form
        onSubmit={handleSubmit}
        aria-label="@ 频道"
        data-testid="mention-channel"
        className="flex flex-col gap-2"
      >
        <div className="flex gap-2">
          <Input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="@智能体 追加的指令…"
            aria-label="@ 输入框"
            data-testid="mention-input"
            className="flex-1"
          />
          <Button type="submit" data-testid="mention-submit" size="icon">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        {error !== null && (
          <div
            role="alert"
            data-testid="mention-error"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground"
          >
            {error}
          </div>
        )}
      </form>
    </Card>
  );
}
