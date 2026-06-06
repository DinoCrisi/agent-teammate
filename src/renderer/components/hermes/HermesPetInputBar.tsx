import { ArrowUp, ChevronDown, Plus } from 'lucide-react';
import type { FormEvent, KeyboardEvent } from 'react';

export interface HermesPetInputBarProps {
  readonly draft: string;
  readonly engineLabel: string;
  readonly engineOptions?: readonly string[];
  readonly onDraftChange: (value: string) => void;
  readonly onEngineChange?: (label: string) => void;
  readonly onSubmit: () => void;
  readonly submitting?: boolean;
  readonly error?: string | null;
  readonly messageCount?: number;
  readonly inputTestId?: string;
}

export function HermesPetInputBar(props: HermesPetInputBarProps): JSX.Element {
  const {
    draft,
    engineLabel,
    engineOptions,
    onDraftChange,
    onEngineChange,
    onSubmit,
    submitting = false,
    error = null,
    messageCount = 0,
    inputTestId = 'hermes-island-input',
  } = props;

  const contextPct = Math.min(99, messageCount * 12);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <footer className="hermes-pet-footer shrink-0 px-3 pb-3 pt-2">
      <div className="mb-2 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Context</span>
        <span className="tabular-nums text-orange-600/80">
          {contextPct}% · {messageCount * 41}/1.0M
        </span>
      </div>
      <div className="mb-1.5 h-px w-full bg-border/60" />
      <form onSubmit={handleFormSubmit}>
        <div className="hermes-pet-input-bar">
          <button
            type="button"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-black/5"
            aria-label="更多"
          >
            <Plus className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="消息"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
            data-testid={inputTestId}
            autoFocus
          />
          {engineOptions !== undefined && engineOptions.length > 1 && onEngineChange !== undefined ? (
            <select
              value={engineLabel}
              onChange={(e) => onEngineChange(e.target.value)}
              className="max-w-[5.5rem] shrink-0 rounded-full border-0 bg-transparent py-1 pl-2 pr-0 text-[11px] text-muted-foreground outline-none"
              aria-label="选择引擎"
            >
              {engineOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              className="flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-black/5"
            >
              {engineLabel}
              <ChevronDown className="h-3 w-3" />
            </button>
          )}
          <button
            type="submit"
            className="hermes-pet-send"
            disabled={draft.trim().length === 0 || submitting}
            aria-label="发送"
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </div>
        {error !== null && (
          <p role="alert" className="mt-1.5 text-center text-[10px] text-destructive">
            {error}
          </p>
        )}
      </form>
    </footer>
  );
}
