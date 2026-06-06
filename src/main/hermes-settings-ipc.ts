/**
 * Hermes preferences IPC — hotkeys and related desktop settings.
 */

import { ipcMain } from 'electron';
import { reloadGlobalHotkeys } from './desktop-shell';
import {
  loadHermesPreferences,
  saveHermesPreferences,
  type HermesHotkeyBindings,
  type HermesPreferences,
} from './hermes-preferences';

export function registerHermesSettingsIpc(): void {
  ipcMain.handle('hermes:getPrefs', (): HermesPreferences => loadHermesPreferences());
  ipcMain.handle('hermes:setHotkeys', (_e, hotkeys: Partial<HermesHotkeyBindings>) => {
    const next = saveHermesPreferences({ hotkeys: { ...loadHermesPreferences().hotkeys, ...hotkeys } });
    reloadGlobalHotkeys();
    return next;
  });
}
