/**
 * Group assistant threads into HermesPet-style date sections.
 */

import type { AssistantThread } from '../../shared/assistant-types';

export type HistoryDateSection = 'today' | 'yesterday' | 'week' | 'earlier';

export const HISTORY_SECTION_ORDER: readonly HistoryDateSection[] = [
  'today',
  'yesterday',
  'week',
  'earlier',
];

export const HISTORY_SECTION_LABELS: Record<HistoryDateSection, string> = {
  today: '今天',
  yesterday: '昨天',
  week: '本周',
  earlier: '更早',
};

export function historyDateSection(updatedAt: number, now = Date.now()): HistoryDateSection {
  const dayMs = 86_400_000;
  const startOfDay = (ts: number): number => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  const todayStart = startOfDay(now);
  const threadDay = startOfDay(updatedAt);

  if (threadDay >= todayStart) return 'today';
  if (threadDay >= todayStart - dayMs) return 'yesterday';
  if (threadDay >= todayStart - 7 * dayMs) return 'week';
  return 'earlier';
}

export interface HistorySectionGroup {
  readonly section: HistoryDateSection;
  readonly label: string;
  readonly threads: readonly AssistantThread[];
}

export function groupThreadsByHistorySection(
  threads: readonly AssistantThread[],
  now = Date.now(),
): HistorySectionGroup[] {
  const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
  const buckets = new Map<HistoryDateSection, AssistantThread[]>();

  for (const thread of sorted) {
    const section = historyDateSection(thread.updatedAt, now);
    const list = buckets.get(section);
    if (list === undefined) {
      buckets.set(section, [thread]);
    } else {
      list.push(thread);
    }
  }

  return HISTORY_SECTION_ORDER.flatMap((section) => {
    const items = buckets.get(section);
    if (items === undefined || items.length === 0) return [];
    return [{ section, label: HISTORY_SECTION_LABELS[section], threads: items }];
  });
}
