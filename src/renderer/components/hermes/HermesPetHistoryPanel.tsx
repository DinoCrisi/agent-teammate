import { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import type { AssistantThread } from '../../../shared/assistant-types';
import { groupThreadsByHistorySection } from '../../lib/hermes-history-sections';
import { cn } from '../../lib/utils';

function formatRelative(ts: number): string {
  const delta = Date.now() - ts;
  if (delta < 60_000) return '刚刚';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`;
  return `${Math.floor(delta / 86_400_000)} 天前`;
}

export interface HermesPetHistoryPanelProps {
  readonly threads: readonly AssistantThread[];
  readonly activeSlot: number;
  readonly onSelect: (slot: number) => void;
}

export function HermesPetHistoryPanel(props: HermesPetHistoryPanelProps): JSX.Element {
  const { threads, activeSlot, onSelect } = props;
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [query, threads]);

  const sections = useMemo(
    () => groupThreadsByHistorySection(filtered),
    [filtered],
  );

  return (
    <div data-testid="hermes-history-panel">
      <div className="mb-3 flex items-center gap-2">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">历史对话</h3>
      </div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜关键词，或一句话描述…"
        className="mb-3 w-full rounded-xl border border-white/50 bg-white/40 px-3 py-2 text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
        data-testid="hermes-history-search"
      />
      {sections.length === 0 ? (
        <p className="py-8 text-center text-[12px] text-muted-foreground">
          {query.trim().length > 0 ? '没有匹配的对话' : '暂无历史对话'}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {sections.map((section) => (
            <section key={section.section} data-testid={`hermes-history-section-${section.section}`}>
              <h4 className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {section.label}
              </h4>
              <ul className="flex flex-col gap-1">
                {section.threads.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(t.slotIndex)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/50',
                        t.slotIndex === activeSlot && 'bg-white/60',
                      )}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          t.status === 'done'
                            ? 'bg-emerald-400'
                            : t.status === 'error'
                              ? 'bg-red-400'
                              : t.status === 'streaming'
                                ? 'animate-pulse bg-amber-400'
                                : 'bg-amber-300',
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{t.title}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {t.messages.length} 条 · {formatRelative(t.updatedAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
