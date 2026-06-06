import { describe, expect, test } from 'vitest';
import type { AssistantThread } from '../../shared/assistant-types';
import {
  groupThreadsByHistorySection,
  historyDateSection,
} from './hermes-history-sections';

function thread(updatedAt: number, slotIndex: number): AssistantThread {
  return {
    id: `t-${slotIndex}`,
    slotIndex,
    engineId: '@claude',
    engineLocked: false,
    title: `Thread ${slotIndex}`,
    messages: [],
    status: 'done',
    createdAt: updatedAt,
    updatedAt,
  };
}

describe('hermes-history-sections', () => {
  const now = new Date('2026-06-05T15:00:00').getTime();
  const todayStart = new Date('2026-06-05T00:00:00').getTime();

  test('classifies today, yesterday, week, and earlier', () => {
    expect(historyDateSection(todayStart + 3_600_000, now)).toBe('today');
    expect(historyDateSection(todayStart - 86_400_000, now)).toBe('yesterday');
    expect(historyDateSection(todayStart - 3 * 86_400_000, now)).toBe('week');
    expect(historyDateSection(todayStart - 10 * 86_400_000, now)).toBe('earlier');
  });

  test('groups threads in display order with empty sections omitted', () => {
    const groups = groupThreadsByHistorySection(
      [
        thread(todayStart + 1_000, 0),
        thread(todayStart - 86_400_000, 1),
        thread(todayStart - 10 * 86_400_000, 2),
      ],
      now,
    );

    expect(groups.map((g) => g.section)).toEqual(['today', 'yesterday', 'earlier']);
    expect(groups[0]?.threads).toHaveLength(1);
    expect(groups[0]?.threads[0]?.slotIndex).toBe(0);
  });
});
