/**
 * Global hotkeys — HermesPet GlobalHotkey.swift defaults on Electron.
 *
 * Default mapping (Windows/Linux use Ctrl; macOS uses Command via Electron):
 *   Ctrl+Shift+H     → toggle chat window
 *   Ctrl+Shift+Space → Quick Ask overlay
 *   Ctrl+Shift+J     → screenshot attach (stub — notifies island)
 */

import { globalShortcut } from 'electron';
import {
  DEFAULT_HERMES_HOTKEYS,
  loadHermesPreferences,
  type HermesHotkeyBindings,
} from './hermes-preferences';

export interface GlobalHotkeyHandlers {
  readonly toggleChat: () => void;
  readonly quickAsk: () => void;
  readonly screenshotAttach?: () => void;
}

function registerBinding(accelerator: string, handler: () => void): void {
  if (accelerator.length === 0) return;
  try {
    if (!globalShortcut.isRegistered(accelerator)) {
      globalShortcut.register(accelerator, handler);
    }
  } catch {
    /* invalid accelerator — skip */
  }
}

export function registerGlobalHotkeys(
  handlers: GlobalHotkeyHandlers,
  bindings: HermesHotkeyBindings = loadHermesPreferences().hotkeys,
): void {
  globalShortcut.unregisterAll();
  registerBinding(bindings.toggleChat, () => handlers.toggleChat());
  registerBinding(bindings.quickAsk, () => handlers.quickAsk());
  if (handlers.screenshotAttach !== undefined) {
    registerBinding(bindings.screenshot, () => handlers.screenshotAttach!());
  }
}

export { DEFAULT_HERMES_HOTKEYS as HERMES_DEFAULT_HOTKEYS };
