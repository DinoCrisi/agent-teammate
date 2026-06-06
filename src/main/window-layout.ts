import type { BrowserWindow } from 'electron';

export type WindowAppMode = 'assistant' | 'studio';

export const ASSISTANT_WINDOW = { width: 400, height: 640 };
export const STUDIO_WINDOW = { width: 1280, height: 800 };

export function applyMainWindowLayout(win: BrowserWindow, mode: WindowAppMode): void {
  const size = mode === 'assistant' ? ASSISTANT_WINDOW : STUDIO_WINDOW;
  win.setMinimumSize(mode === 'assistant' ? 360 : 960, mode === 'assistant' ? 520 : 600);
  win.setSize(size.width, size.height);
  win.center();
}
