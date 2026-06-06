import { describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TaskCardList } from './TaskCardList';
import type { PlannedTask } from '../lib/planned-task';

const tasks: readonly PlannedTask[] = [
  { id: 't1', title: 'Review PR', mode: 'claude', priority: 'high' },
  { id: 't2', title: 'Ship fix', mode: 'codex' },
];

describe('TaskCardList', () => {
  test('renders task cards with header count', () => {
    render(<TaskCardList tasks={tasks} />);
    expect(screen.getByTestId('task-card-list')).toBeTruthy();
    expect(screen.getByText('待办 · 2 项')).toBeTruthy();
    expect(screen.getByTestId('task-card-t1')).toBeTruthy();
    expect(screen.getByTestId('task-card-t2')).toBeTruthy();
  });

  test('dismisses card on skip and shows done state when all dismissed', () => {
    vi.useFakeTimers();
    render(<TaskCardList tasks={tasks} />);
    act(() => {
      fireEvent.click(screen.getByTestId('task-card-skip-t1'));
      fireEvent.click(screen.getByTestId('task-card-skip-t2'));
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('task-card-list-done')).toBeTruthy();
    expect(screen.getByText('都安排好啦 ✓')).toBeTruthy();
    vi.useRealTimers();
    cleanup();
  });

  test('calls onDispatch and removes card', () => {
    vi.useFakeTimers();
    const onDispatch = vi.fn();
    render(<TaskCardList tasks={[tasks[0]!]} onDispatchTask={onDispatch} />);
    act(() => {
      fireEvent.click(screen.getByTestId('task-card-dispatch-t1'));
    });
    expect(onDispatch).toHaveBeenCalledWith(tasks[0]);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByTestId('task-card-t1')).toBeNull();
    vi.useRealTimers();
    cleanup();
  });
});
