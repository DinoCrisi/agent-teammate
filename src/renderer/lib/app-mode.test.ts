import { beforeEach, describe, expect, test, vi } from 'vitest';
import { readAppMode, setAppMode, subscribeAppMode } from './app-mode';

vi.mock('./desktop-bridge', () => ({
  isDesktopBridgeAvailable: () => false,
  syncMainWindowMode: vi.fn(),
}));

describe('app-mode', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });

  test('defaults to assistant', () => {
    expect(readAppMode()).toBe('assistant');
  });

  test('persists studio mode with unified hermes surface', () => {
    setAppMode('studio');
    expect(readAppMode()).toBe('studio');
    expect(document.documentElement.classList.contains('asf-surface-studio')).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  test('assistant mode uses light assistant surface', () => {
    setAppMode('assistant');
    expect(document.documentElement.classList.contains('asf-surface-assistant')).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  test('notifies subscribers', () => {
    const handler = vi.fn();
    const unsub = subscribeAppMode(handler);
    setAppMode('studio');
    expect(handler).toHaveBeenCalled();
    unsub();
  });
});
