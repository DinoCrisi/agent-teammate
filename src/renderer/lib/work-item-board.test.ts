import { describe, expect, test } from 'vitest';
import type { WorkItem } from '../../shared/types';
import {
  BOARD_COLUMNS,
  boardVisibleItems,
  groupWorkItemsByStatus,
} from './work-item-board';

function item(id: string, status: WorkItem['status'], updatedAt: number): WorkItem {
  return {
    id,
    title: id,
    status,
    createdAt: 0,
    updatedAt,
  };
}

describe('work-item-board', () => {
  test('groups items into status buckets sorted by updatedAt desc', () => {
    const grouped = groupWorkItemsByStatus([
      item('a', 'todo', 100),
      item('b', 'todo', 300),
      item('c', 'done', 200),
    ]);
    expect(grouped.todo.map((i) => i.id)).toEqual(['b', 'a']);
    expect(grouped.done.map((i) => i.id)).toEqual(['c']);
    expect(BOARD_COLUMNS).toContain('in_progress');
  });

  test('hides cancelled from board list', () => {
    const visible = boardVisibleItems([
      item('x', 'cancelled', 1),
      item('y', 'todo', 2),
    ]);
    expect(visible.map((i) => i.id)).toEqual(['y']);
  });
});
