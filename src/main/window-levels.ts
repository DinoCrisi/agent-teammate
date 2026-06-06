/**
 * Window z-order — mirrors HermesPet Sources/WindowLevels.swift on Electron.
 */

/** Chat, Quick Ask, intelligence overlays — above normal apps. */
export const CHAT_ALWAYS_ON_TOP_LEVEL = 'floating' as const;

/** Dynamic Island pill — above chat overlays. */
export const ISLAND_ALWAYS_ON_TOP_LEVEL = 'screen-saver' as const;

/** Quick Ask spotlight — same tier as chat. */
export const QUICK_ASK_ALWAYS_ON_TOP_LEVEL = 'floating' as const;
