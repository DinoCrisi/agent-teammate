import { describe, expect, test, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StatusIsland } from './StatusIsland';

const getCliPoolSnapshot = vi.fn();
const subscribeCliPool = vi.fn();

vi.mock('../cli-bridge', () => ({
  getCliPoolSnapshot: () => getCliPoolSnapshot(),
  subscribeCliPool: (handler: (snap: unknown) => void) => {
    subscribeCliPool(handler);
    handler(getCliPoolSnapshot());
    return () => {};
  },
}));

describe('StatusIsland', () => {
  beforeEach(() => {
    cleanup();
    getCliPoolSnapshot.mockReset();
    subscribeCliPool.mockReset();
  });

  test('renders nothing when pool is idle', () => {
    getCliPoolSnapshot.mockReturnValue({ running: 0, queued: 0, maxConcurrent: 2 });
    const { container } = render(<StatusIsland />);
    expect(container.firstChild).toBeNull();
  });

  test('shows running count when CLI is active', () => {
    getCliPoolSnapshot.mockReturnValue({ running: 1, queued: 0, maxConcurrent: 2 });
    render(<StatusIsland />);
    expect(screen.getByTestId('status-island')).toBeTruthy();
    expect(screen.getByText(/1 路 CLI 运行中/)).toBeTruthy();
  });

  test('shows queued count', () => {
    getCliPoolSnapshot.mockReturnValue({ running: 2, queued: 3, maxConcurrent: 2 });
    render(<StatusIsland />);
    expect(screen.getByText(/2 路 CLI 运行中/)).toBeTruthy();
    expect(screen.getByText(/3 个排队/)).toBeTruthy();
  });
});
