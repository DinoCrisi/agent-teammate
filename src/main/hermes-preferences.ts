/**
 * HermesPet desktop preferences persisted in userData.
 */

import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_HERMES_HOTKEYS,
  DEFAULT_HERMES_PREFERENCES,
  type HermesHotkeyBindings,
  type HermesPreferences,
} from '../shared/hermes-preferences-types';

export type { HermesHotkeyBindings, HermesPreferences } from '../shared/hermes-preferences-types';
export { DEFAULT_HERMES_HOTKEYS } from '../shared/hermes-preferences-types';

function prefsPath(): string {
  return path.join(app.getPath('userData'), 'hermes-preferences.json');
}

export function loadHermesPreferences(): HermesPreferences {
  try {
    const raw = fs.readFileSync(prefsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<HermesPreferences>;
    const hotkeys = (parsed.hotkeys ?? {}) as Partial<HermesHotkeyBindings>;
    return {
      permissionUiEnabled: parsed.permissionUiEnabled === true,
      permissionHookPort:
        typeof parsed.permissionHookPort === 'number' ? parsed.permissionHookPort : 0,
      hotkeys: {
        toggleChat:
          typeof hotkeys.toggleChat === 'string' && hotkeys.toggleChat.length > 0
            ? hotkeys.toggleChat
            : DEFAULT_HERMES_HOTKEYS.toggleChat,
        quickAsk:
          typeof hotkeys.quickAsk === 'string' && hotkeys.quickAsk.length > 0
            ? hotkeys.quickAsk
            : DEFAULT_HERMES_HOTKEYS.quickAsk,
        screenshot:
          typeof hotkeys.screenshot === 'string' && hotkeys.screenshot.length > 0
            ? hotkeys.screenshot
            : DEFAULT_HERMES_HOTKEYS.screenshot,
      },
    };
  } catch {
    return { ...DEFAULT_HERMES_PREFERENCES };
  }
}

export function saveHermesPreferences(patch: Partial<HermesPreferences>): HermesPreferences {
  const next = { ...loadHermesPreferences(), ...patch };
  fs.mkdirSync(path.dirname(prefsPath()), { recursive: true });
  fs.writeFileSync(prefsPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function isPermissionUiEnabled(): boolean {
  return loadHermesPreferences().permissionUiEnabled;
}
