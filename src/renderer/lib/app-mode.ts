/**
 * Dual morphology: HermesPet-style assistant vs multi-agent studio.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { isDesktopBridgeAvailable, syncMainWindowMode } from './desktop-bridge';

export type AppMode = 'assistant' | 'studio';

const STORAGE_KEY = 'asf-app-mode';

type AppModeListener = () => void;
const listeners = new Set<AppModeListener>();

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      /* subscriber error */
    }
  }
}

export function readAppMode(): AppMode {
  if (typeof window === 'undefined') return 'assistant';
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return raw === 'studio' ? 'studio' : 'assistant';
}

export function subscribeAppMode(listener: AppModeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function applyAppModeSurface(
  mode: AppMode,
  shell: 'main' | 'island' | 'quick-ask' | 'chat' | 'pin' = 'main',
): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.classList.remove('asf-surface-studio', 'asf-surface-assistant', 'dark');
  if (shell === 'main' && mode === 'studio') {
    html.classList.add('asf-surface-studio');
  } else {
    html.classList.add('asf-surface-assistant');
  }
  applyPlatformSurface();
}

export function applyPlatformSurface(): void {
  if (typeof document === 'undefined') return;
  const w = globalThis as unknown as { asf?: { desktop?: { platform?: string } } };
  let platform = w.asf?.desktop?.platform ?? '';
  if (platform.length === 0 && typeof navigator !== 'undefined') {
    if (/Win/i.test(navigator.userAgent)) platform = 'win32';
    else if (/Mac/i.test(navigator.userAgent)) platform = 'darwin';
  }
  document.documentElement.classList.toggle('asf-platform-win32', platform === 'win32');
  document.documentElement.classList.toggle('asf-platform-darwin', platform === 'darwin');
}

export function setAppMode(mode: AppMode): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, mode);
  }
  applyAppModeSurface(mode, 'main');
  if (isDesktopBridgeAvailable()) {
    syncMainWindowMode(mode);
  }
  emit();
}

export function useAppMode(): readonly [AppMode, (mode: AppMode) => void] {
  const mode = useSyncExternalStore(
    subscribeAppMode,
    readAppMode,
    (): AppMode => 'assistant',
  );
  const setMode = useCallback((next: AppMode) => setAppMode(next), []);
  return [mode, setMode] as const;
}
