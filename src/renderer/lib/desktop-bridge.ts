/**
 * Renderer bridge for tray, Quick Ask, and notification IPC.
 */

export interface QuickAskOpenPayload {
  readonly contextText: string;
}

export interface CliNotificationClickPayload {
  readonly requestId: string;
  readonly cliId: string;
}

interface IslandSize {
  readonly width: number;
  readonly height: number;
}

export type DesktopAppMode = 'assistant' | 'studio';

export interface DesktopOpenModePayload {
  readonly mode: DesktopAppMode;
}

export interface DesktopOpenStudioNavPayload {
  readonly nav: string;
}

export interface ChatOpenPayload {
  readonly contextText: string;
  readonly screenshotPath?: string;
  readonly screenshotWidth?: number;
  readonly screenshotHeight?: number;
  readonly ocrText?: string;
}

interface DesktopBridge {
  onQuickAskOpen(handler: (payload: QuickAskOpenPayload) => void): () => void;
  onNotificationClick(handler: (payload: CliNotificationClickPayload) => void): () => void;
  onOpenMode(handler: (payload: DesktopOpenModePayload) => void): () => void;
  onChatOpen(handler: (payload: ChatOpenPayload) => void): () => void;
  closeQuickAsk(): void;
  showMainWindow(): void;
  openQuickAsk(): void;
  toggleChatWindow(contextText?: string): void;
  hideChatWindow(): void;
  openAssistantChat(contextText?: string): void;
  setQuickAskPinned(pinned: boolean): void;
  setIslandSize(size: IslandSize): void;
  setAppWindowMode(mode: DesktopAppMode): void;
  openMode(mode: DesktopAppMode): void;
  openStudioNav(nav: string): void;
  onOpenStudioNav(handler: (payload: DesktopOpenStudioNavPayload) => void): () => void;
  showIslandContextMenu(): void;
  readonly platform: NodeJS.Platform;
}

function bridge(): DesktopBridge | null {
  const w = globalThis as unknown as { asf?: { desktop?: DesktopBridge } };
  return w.asf?.desktop ?? null;
}

export function isDesktopBridgeAvailable(): boolean {
  return bridge() !== null;
}

export function onQuickAskOpen(handler: (payload: QuickAskOpenPayload) => void): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onQuickAskOpen(handler);
}

export function onCliNotificationClick(
  handler: (payload: CliNotificationClickPayload) => void,
): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onNotificationClick(handler);
}

export function closeQuickAskShell(): void {
  bridge()?.closeQuickAsk();
}

export function showMainWindow(): void {
  bridge()?.showMainWindow();
}

export function openQuickAskOverlay(): void {
  bridge()?.openQuickAsk();
}

export function toggleChatWindow(contextText = ''): void {
  bridge()?.toggleChatWindow(contextText);
}

export function hideChatWindow(): void {
  bridge()?.hideChatWindow();
}

export function openAssistantChat(contextText = ''): void {
  bridge()?.openAssistantChat(contextText);
}

export function setQuickAskPinned(pinned: boolean): void {
  bridge()?.setQuickAskPinned(pinned);
}

export function onChatOpen(handler: (payload: ChatOpenPayload) => void): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onChatOpen(handler);
}

export function reportIslandSize(size: IslandSize): void {
  bridge()?.setIslandSize(size);
}

export function syncMainWindowMode(mode: DesktopAppMode): void {
  bridge()?.setAppWindowMode(mode);
}

export function onDesktopOpenMode(
  handler: (payload: DesktopOpenModePayload) => void,
): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onOpenMode(handler);
}

export function openMainInMode(mode: DesktopAppMode): void {
  bridge()?.openMode(mode);
}

export function openStudioNav(nav: string): void {
  bridge()?.openStudioNav(nav);
}

export function onDesktopOpenStudioNav(
  handler: (payload: DesktopOpenStudioNavPayload) => void,
): () => void {
  const b = bridge();
  if (b === null) return () => {};
  return b.onOpenStudioNav(handler);
}

export function showIslandContextMenu(): void {
  bridge()?.showIslandContextMenu();
}
