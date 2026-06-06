/**
 * AI question card — HermesPet QuestionCardView port.
 */

import { MessageCircle, X } from 'lucide-react';
import { useState } from 'react';
import type { QuestionRequest } from '../../../shared/permission-types';
import { answerQuestionCard, rejectQuestionCard } from '../../lib/permission-bridge';
import { cn } from '../../lib/utils';

export interface HermesQuestionCardProps {
  readonly request: QuestionRequest;
}

export function HermesQuestionCard({ request }: HermesQuestionCardProps): JSX.Element {
  const [selected, setSelected] = useState<ReadonlyArray<Set<string>>>(() =>
    request.questions.map(() => new Set<string>()),
  );

  const toggleOption = (qIdx: number, label: string, multiple: boolean): void => {
    setSelected((prev) => {
      const next = prev.map((s) => new Set(s));
      const set = next[qIdx] ?? new Set<string>();
      if (multiple) {
        if (set.has(label)) set.delete(label);
        else set.add(label);
      } else {
        set.clear();
        set.add(label);
        void answerQuestionCard(
          request.id,
          request.questions.map((_, i) =>
            i === qIdx ? [...set] : [...(next[i] ?? new Set())],
          ),
        );
        return next;
      }
      next[qIdx] = set;
      return next;
    });
  };

  const submitMultiple = (): void => {
    void answerQuestionCard(
      request.id,
      request.questions.map((_, i) => [...(selected[i] ?? new Set())]),
    );
  };

  const hasMultiple = request.questions.some((q) => q.multiple === true);

  return (
    <div className="hermes-island-card hermes-question-card" data-testid="hermes-question-card">
      <div className="mb-3 flex items-center gap-1.5">
        <MessageCircle className="h-3.5 w-3.5 text-cyan-600" />
        <span className="text-[11px] font-medium text-cyan-700">AI 想问你</span>
        <button
          type="button"
          className="hermes-island-no-drag ml-auto text-muted-foreground hover:text-foreground"
          aria-label="关闭"
          onClick={() => void rejectQuestionCard(request.id)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {request.questions.map((q, qIdx) => (
        <div key={`${request.id}-q-${qIdx}`} className="mb-3">
          <p className="mb-2 text-[13px] font-medium leading-snug">{q.question}</p>
          <div className="flex flex-col gap-1">
            {q.options.map((opt) => {
              const active = selected[qIdx]?.has(opt.label) === true;
              return (
                <button
                  key={opt.label}
                  type="button"
                  className={cn(
                    'hermes-island-no-drag rounded-lg border px-3 py-2 text-left text-[12px] transition-colors',
                    active
                      ? 'border-cyan-400/60 bg-cyan-50/80 text-foreground'
                      : 'border-white/50 bg-white/30 text-foreground/90 hover:bg-white/50',
                  )}
                  onClick={() => toggleOption(qIdx, opt.label, q.multiple === true)}
                >
                  <span className="font-medium">{opt.label}</span>
                  {opt.description !== undefined && opt.description.length > 0 && (
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {opt.description}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {hasMultiple && (
        <button
          type="button"
          className="hermes-island-no-drag w-full rounded-lg bg-cyan-600 py-2 text-[12px] font-medium text-white"
          onClick={submitMultiple}
        >
          提交
        </button>
      )}
    </div>
  );
}
