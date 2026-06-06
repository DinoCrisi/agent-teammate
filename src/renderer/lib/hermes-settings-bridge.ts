/**
 * Renderer bridge for Hermes desktop preferences.
 */

import type { HermesHotkeyBindings, HermesPreferences } from '../../shared/hermes-preferences-types';

interface HermesSettingsBridge {
  getPrefs(): Promise<HermesPreferences>;
  setHotkeys(hotkeys: Partial<HermesHotkeyBindings>): Promise<HermesPreferences>;
}

function bridge(): HermesSettingsBridge | null {
  const w = globalThis as unknown as { asf?: { hermes?: HermesSettingsBridge } };
  return w.asf?.hermes ?? null;
}

export async function fetchHermesPrefs(): Promise<HermesPreferences | null> {
  const b = bridge();
  if (b === null) return null;
  return b.getPrefs();
}

export async function saveHermesHotkeys(
  hotkeys: Partial<HermesHotkeyBindings>,
): Promise<HermesPreferences | null> {
  const b = bridge();
  if (b === null) return null;
  return b.setHotkeys(hotkeys);
}

export type { HermesHotkeyBindings, HermesPreferences };
