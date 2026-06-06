import { describe, expect, test, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SystemIsland } from './SystemIsland';

const getCliPoolSnapshot = vi.fn();
const subscribeCliPool = vi.fn();
const openQuickAskOverlay = vi.fn();
const reportIslandSize = vi.fn();

vi.mock('../cli-bridge', () => ({
  getCliPoolSnapshot: () => getCliPoolSnapshot(),
  subscribeCliPool: (handler: (snap: unknown) => void) => {
    subscribeCliPool(handler);
    handler(getCliPoolSnapshot());
    return () => {};
  },
}));

vi.mock('../lib/desktop-bridge', () => ({
  openQuickAskOverlay: () => openQuickAskOverlay(),
  reportIslandSize: (size: unknown) => reportIslandSize(size),
  showMainWindow: vi.fn(),
}));

describe('SystemIsland', () => {
  beforeEach(() => {
    cleanup();
    getCliPoolSnapshot.mockReset();
    subscribeCliPool.mockReset();
    openQuickAskOverlay.mockReset();
    reportIslandSize.mockReset();
    getCliPoolSnapshot.mockReturnValue({ running: 0, queued: 0, maxConcurrent: 2 });
  });

  test('always shows idle pill', () => {
    render(<SystemIsland />);
    expect(screen.getByTestId('system-island')).toBeTruthy();
    expect(screen.getByText('个人助手')).toBeTruthy();
  });

  test('click opens quick ask overlay', () => {
    render(<SystemIsland />);
    fireEvent.click(screen.getByTestId('system-island'));
    expect(openQuickAskOverlay).toHaveBeenCalledTimes(1);
  });

  test('shows CLI status when active', () => {
    getCliPoolSnapshot.mockReturnValue({ running: 1, queued: 0, maxConcurrent: 2 });
    render(<SystemIsland />);
    expect(screen.getByText(/1 路 CLI 运行中/)).toBeTruthy();
    expect(reportIslandSize).toHaveBeenCalledWith({ width: 420, height: 72 });
  });
});
