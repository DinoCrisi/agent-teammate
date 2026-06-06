/**
 * Work-item kanban column helpers (Paperclip Issue board subset).
 */

import type { WorkItem, WorkItemStatus } from '../../shared/types';

/** Active kanban columns in display order. */
export const BOARD_COLUMNS: readonly WorkItemStatus[] = [
  'backlog',
  'todo',
  'in_progress',
  'in_review',
  'done',
] as const;

export const WORK_ITEM_STATUS_LABEL: Record<WorkItemStatus, string> = {
  backlog: 'Backlog',
  todo: 'Todo',
  in_progress: '进行中',
  in_review: '审查中',
  done: '完成',
  cancelled: '已取消',
};

export const WORK_ITEM_STATUS_VARIANT: Record<
  WorkItemStatus,
  'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'info' | 'accent'
> = {
  backlog: 'secondary',
  todo: 'outline',
  in_progress: 'warning',
  in_review: 'accent',
  done: 'success',
  cancelled: 'secondary',
};

export function groupWorkItemsByStatus(
  items: readonly WorkItem[],
): Readonly<Record<WorkItemStatus, readonly WorkItem[]>> {
  const buckets: Record<WorkItemStatus, WorkItem[]> = {
    backlog: [],
    todo: [],
    in_progress: [],
    in_review: [],
    done: [],
    cancelled: [],
  };
  for (const item of items) {
    buckets[item.status].push(item);
  }
  for (const key of Object.keys(buckets) as WorkItemStatus[]) {
    buckets[key].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return buckets;
}

export function boardVisibleItems(items: readonly WorkItem[]): WorkItem[] {
  return items.filter((item) => item.status !== 'cancelled');
}
