/**
 * Shared HermesPet desktop preference types (main + renderer).
 */

export interface HermesHotkeyBindings {
  toggleChat: string;
  quickAsk: string;
  screenshot: string;
}

export interface HermesPreferences {
  permissionUiEnabled: boolean;
  permissionHookPort: number;
  hotkeys: HermesHotkeyBindings;
}

export const DEFAULT_HERMES_HOTKEYS: HermesHotkeyBindings = {
  toggleChat: 'CommandOrControl+Shift+H',
  quickAsk: 'CommandOrControl+Shift+Space',
  screenshot: 'CommandOrControl+Shift+J',
};

export const DEFAULT_HERMES_PREFERENCES: HermesPreferences = {
  permissionUiEnabled: false,
  permissionHookPort: 0,
  hotkeys: { ...DEFAULT_HERMES_HOTKEYS },
};
