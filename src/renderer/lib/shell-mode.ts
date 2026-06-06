export type AppShellMode = 'main' | 'quick-ask' | 'island' | 'chat' | 'pin';

export function readShellMode(): AppShellMode {
  if (typeof window === 'undefined') return 'main';
  const shell = new URLSearchParams(window.location.search).get('shell');
  if (shell === 'quick-ask') return 'quick-ask';
  if (shell === 'island') return 'island';
  if (shell === 'chat') return 'chat';
  if (shell === 'pin') return 'pin';
  return 'main';
}

export function isQuickAskShell(): boolean {
  return readShellMode() === 'quick-ask';
}

export function isIslandShell(): boolean {
  return readShellMode() === 'island';
}

export function isChatShell(): boolean {
  return readShellMode() === 'chat';
}

export function isPinShell(): boolean {
  return readShellMode() === 'pin';
}

export function readPinShellId(): string | null {
  if (!isPinShell()) return null;
  return new URLSearchParams(window.location.search).get('pinId');
}
