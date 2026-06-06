/**
 * Issue kanban board — WorkItem columns with @dnd-kit drag-and-drop.
 *
 * Validates: Requirements 13.1–13.3 (WorkItem persistence + UI)
 */

import { useCallback, useMemo, useState, type FormEvent } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { CircleDot, LayoutGrid, List, Plus } from 'lucide-react';
import type { WorkItem, WorkItemId, WorkItemStatus } from '../../shared/types';
import type { PersistenceStore } from '../../persistence/browser';
import {
  BOARD_COLUMNS,
  WORK_ITEM_STATUS_LABEL,
  groupWorkItemsByStatus,
  boardVisibleItems,
} from '../lib/work-item-board';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';

type ViewMode = 'board' | 'list';

export interface IssuesBoardViewProps {
  readonly workItems: readonly WorkItem[];
  readonly persistenceStore: PersistenceStore;
  readonly onSelect: (id: WorkItemId) => void;
  readonly onRefresh: () => void;
}

export function IssuesBoardView(props: IssuesBoardViewProps): JSX.Element {
  const { workItems, persistenceStore, onSelect, onRefresh } = props;
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('board');
  const [activeId, setActiveId] = useState<WorkItemId | null>(null);

  const visible = useMemo(() => boardVisibleItems(workItems), [workItems]);
  const grouped = useMemo(() => groupWorkItemsByStatus(visible), [visible]);
  const activeItem = useMemo(
    () => (activeId === null ? undefined : visible.find((w) => w.id === activeId)),
    [activeId, visible],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const handleCreate = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const title = draft.trim();
      if (title.length === 0) {
        setError('请输入标题。');
        return;
      }
      setCreating(true);
      setError(null);
      try {
        await persistenceStore.createWorkItem({
          title,
          status: 'backlog',
          projectKey: 'general',
        });
        setDraft('');
        onRefresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setCreating(false);
      }
    },
    [draft, onRefresh, persistenceStore],
  );

  const moveItem = useCallback(
    async (id: WorkItemId, status: WorkItemStatus): Promise<void> => {
      await persistenceStore.updateWorkItem(id, { status });
      onRefresh();
    },
    [onRefresh, persistenceStore],
  );

  const handleDragStart = useCallback((event: DragStartEvent): void => {
    setActiveId(String(event.active.id) as WorkItemId);
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent): void => {
      setActiveId(null);
      const { active, over } = event;
      if (over === null) return;
      const itemId = String(active.id) as WorkItemId;
      const targetStatus = String(over.id) as WorkItemStatus;
      if (!BOARD_COLUMNS.includes(targetStatus)) return;
      const item = visible.find((w) => w.id === itemId);
      if (item === undefined || item.status === targetStatus) return;
      void moveItem(itemId, targetStatus);
    },
    [moveItem, visible],
  );

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4" data-testid="issues-board-view">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Issues</h2>
          <p className="text-sm text-muted-foreground">
            工作项看板 — 拖拽卡片跨列移动，或切换到列表视图。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border p-0.5" role="group" aria-label="视图模式">
            <Button
              type="button"
              variant={viewMode === 'board' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 px-2"
              onClick={() => setViewMode('board')}
              data-testid="issues-view-board"
              aria-pressed={viewMode === 'board'}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 px-2"
              onClick={() => setViewMode('list')}
              data-testid="issues-view-list"
              aria-pressed={viewMode === 'list'}
            >
              <List className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="新建 backlog 工作项…"
          aria-label="新工作项标题"
          data-testid="new-work-item-input"
          className="h-9 min-w-[200px] flex-1 sm:max-w-md"
        />
        <Button type="submit" size="sm" disabled={creating} data-testid="new-work-item-submit">
          <Plus className="h-3.5 w-3.5" />
          添加
        </Button>
      </form>

      {error !== null && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          {error}
        </div>
      )}

      {viewMode === 'list' ? (
        <IssuesListView items={visible} onSelect={onSelect} />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="grid min-h-[420px] grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {BOARD_COLUMNS.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                items={grouped[status]}
                onSelect={onSelect}
                onMove={moveItem}
              />
            ))}
          </div>
          <DragOverlay>
            {activeItem !== undefined ? (
              <IssueCard item={activeItem} isDragging onSelect={() => {}} />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

function IssuesListView(props: {
  readonly items: readonly WorkItem[];
  readonly onSelect: (id: WorkItemId) => void;
}): JSX.Element {
  const { items, onSelect } = props;
  const ordered = [...items].sort((a, b) => b.updatedAt - a.updatedAt);

  if (ordered.length === 0) {
    return (
      <Card className="border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="issues-list-empty">
        暂无工作项。
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0" data-testid="issues-list-view">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">标题</th>
            <th className="px-4 py-2.5 font-semibold">状态</th>
            <th className="px-4 py-2.5 font-semibold">项目</th>
            <th className="px-4 py-2.5 font-semibold">负责人</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((item) => (
            <tr key={item.id} className="border-t hover:bg-accent/30">
              <td className="px-4 py-3">
                <button
                  type="button"
                  className="text-left font-medium hover:underline"
                  onClick={() => onSelect(item.id)}
                  data-testid={`issue-list-row-${item.id}`}
                >
                  {item.title}
                </button>
              </td>
              <td className="px-4 py-3">
                <Badge variant="secondary" className="text-[10px] uppercase">
                  {WORK_ITEM_STATUS_LABEL[item.status]}
                </Badge>
              </td>
              <td className="px-4 py-3 text-muted-foreground">{item.projectKey ?? 'general'}</td>
              <td className="px-4 py-3 text-muted-foreground">{item.assigneeAgent ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function KanbanColumn(props: {
  readonly status: WorkItemStatus;
  readonly items: readonly WorkItem[];
  readonly onSelect: (id: WorkItemId) => void;
  readonly onMove: (id: WorkItemId, status: WorkItemStatus) => void;
}): JSX.Element {
  const { status, items, onSelect, onMove } = props;
  const idx = BOARD_COLUMNS.indexOf(status);
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <Card
      ref={setNodeRef}
      className={cn(
        'flex flex-col gap-2 border-border/80 bg-muted/20 p-2 transition-colors',
        isOver && 'ring-2 ring-primary/40',
      )}
      data-testid={`kanban-column-${status}`}
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {WORK_ITEM_STATUS_LABEL[status]}
        </span>
        <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
          {items.length}
        </Badge>
      </div>
      <ul className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
        {items.length === 0 ? (
          <li className="px-2 py-6 text-center text-[11px] text-muted-foreground">空</li>
        ) : (
          items.map((item) => (
            <li key={item.id}>
              <DraggableIssueCard item={item} onSelect={onSelect} />
              <div className="mt-1 flex flex-wrap gap-1 px-0.5 md:hidden">
                {idx > 0 && (
                  <MiniMove label="←" onClick={() => void onMove(item.id, BOARD_COLUMNS[idx - 1]!)} />
                )}
                {idx < BOARD_COLUMNS.length - 1 && (
                  <MiniMove label="→" onClick={() => void onMove(item.id, BOARD_COLUMNS[idx + 1]!)} />
                )}
              </div>
            </li>
          ))
        )}
      </ul>
    </Card>
  );
}

function DraggableIssueCard(props: {
  readonly item: WorkItem;
  readonly onSelect: (id: WorkItemId) => void;
}): JSX.Element {
  const { item, onSelect } = props;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.id,
  });
  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes}>
      <IssueCard
        item={item}
        isDragging={isDragging}
        onSelect={onSelect}
      />
    </div>
  );
}

function IssueCard(props: {
  readonly item: WorkItem;
  readonly isDragging: boolean;
  readonly onSelect: (id: WorkItemId) => void;
}): JSX.Element {
  const { item, isDragging, onSelect } = props;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={cn(
        'w-full rounded-md border border-border/60 bg-card px-2.5 py-2 text-left text-[13px]',
        'shadow-sm transition-colors hover:border-border hover:bg-accent/30',
        isDragging && 'opacity-60 shadow-lg',
      )}
      data-testid={`issue-card-${item.id}`}
    >
      <p className="line-clamp-2 font-medium leading-snug">{item.title}</p>
      {item.projectKey !== undefined && item.projectKey !== 'general' && (
        <p className="mt-1 truncate text-[10px] text-muted-foreground">{item.projectKey}</p>
      )}
      {item.assigneeAgent !== undefined && (
        <p className="mt-1 truncate text-[10px] text-muted-foreground">{item.assigneeAgent}</p>
      )}
      {item.sessionId !== undefined && (
        <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
          <CircleDot className="h-2.5 w-2.5 shrink-0 text-emerald-500" />
          已关联会话
        </p>
      )}
    </button>
  );
}

function MiniMove(props: { readonly label: string; readonly onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
      className="rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
      aria-label="移动列"
    >
      {props.label}
    </button>
  );
}

export { WORK_ITEM_STATUS_LABEL };
