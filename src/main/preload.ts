/**
 * Preload script — bridges renderer to main process IPC.
 *
 * Exposes a small `window.asf` surface; in particular the `cli` namespace
 * lets the renderer detect locally installed agent CLIs (Claude Code,
 * Codex, OpenClaw, Hermes, …) and run one prompt at a time, mirroring
 * multica's daemon model.
 */
import { contextBridge, ipcRenderer } from 'electron';

import type {
  ActivityEvent,
  RuntimeDescriptor,
  SessionId,
  SwarmSession,
  WorkItem,
  WorkItemId,
  WakeupJob,
  WakeupJobId,
} from '../shared/types';
import type { CreateWorkItemInput, CreateWakeupJobInput, WorkItemPatch, WakeupJobPatch } from '../persistence/store';

export type CliAgentId =
  | 'claude'
  | 'codex'
  | 'openclaw'
  | 'hermes'
  | 'opencode'
  | 'gemini'
  | 'copilot'
  | 'cursor-agent'
  | 'kimi';

export interface CliAgentDescriptor {
  id: CliAgentId;
  name: string;
  command: string;
  available: boolean;
  version?: string;
}

export type CliEvent =
  | { requestId: string; kind: 'stdout'; text: string }
  | { requestId: string; kind: 'stderr'; text: string }
  | {
      requestId: string;
      kind: 'exit';
      code: number | null;
      signal: string | null;
      sessionId?: string;
    }
  | { requestId: string; kind: 'error'; message: string }
  | { requestId: string; kind: 'queued'; position: number; maxConcurrent: number }
  | { requestId: string; kind: 'started'; maxConcurrent: number };

export interface CliRunRequest {
  requestId: string;
  id: CliAgentId;
  prompt: string;
  model?: string;
  systemPrompt?: string;
  sessionId?: string;
  addDirs?: readonly string[];
}

export interface QuickAskOpenPayload {
  contextText: string;
}

export interface CliNotificationClickPayload {
  requestId: string;
  cliId: string;
}

export interface QuickAskSubmitPayload {
  readonly target: string;
  readonly text: string;
}

export interface IslandExpandPayload {
  readonly contextText: string;
}

export type AssistantThreadStatus = 'idle' | 'streaming' | 'done' | 'error';

export interface AssistantMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
  readonly createdAt: number;
}

export interface AssistantThread {
  readonly id: string;
  readonly slotIndex: number;
  readonly engineId: string;
  readonly engineLocked: boolean;
  title: string;
  messages: AssistantMessage[];
  status: AssistantThreadStatus;
  sessionId?: string;
  agentName?: string;
  cliRequestId?: string;
  readonly createdAt: number;
  updatedAt: number;
}

export interface AssistantStoreState {
  readonly threads: readonly AssistantThread[];
  readonly activeSlot: number;
}

export interface CreateAssistantThreadInput {
  readonly slotIndex?: number;
  readonly engineId: string;
  readonly title?: string;
}

export interface AppendAssistantMessageInput {
  readonly threadId: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
}

export interface PatchAssistantMessageInput {
  readonly threadId: string;
  readonly messageId: string;
  readonly content: string;
  readonly persist?: boolean;
}

export type PermissionDecision = 'once' | 'always' | 'reject';

export interface PermissionRequest {
  readonly id: string;
  readonly sessionId: string;
  readonly toolName: string;
  readonly primaryArg: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly source: 'claude' | 'codex' | 'unknown';
}

export interface QuestionOption {
  readonly label: string;
  readonly description?: string;
}

export interface QuestionInfo {
  readonly question: string;
  readonly options: readonly QuestionOption[];
  readonly multiple?: boolean;
}

export interface QuestionRequest {
  readonly id: string;
  readonly sessionId: string;
  readonly questions: readonly QuestionInfo[];
}

export interface PermissionUiSnapshot {
  readonly permission: PermissionRequest | null;
  readonly question: QuestionRequest | null;
  readonly permissionUiEnabled: boolean;
}

export type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export interface ConnectionSnapshot {
  readonly status: ConnectionStatus;
  readonly message: string;
  readonly cliId: string | null;
  readonly checkedAt: number;
}

export interface ResponseSummaryPayload {
  readonly id: string;
  readonly threadId: string;
  readonly summary: string;
  readonly fullContent: string;
  readonly engineId: string;
  readonly createdAt: number;
}

export interface ResponseSummarySnapshot {
  readonly summary: ResponseSummaryPayload | null;
  readonly copied: boolean;
}

export interface AssistantRuntimeSnapshot {
  readonly taskActive: boolean;
  readonly currentTool: {
    readonly id: string;
    readonly name: string;
    readonly arg: string;
    readonly filePath: string;
    readonly kind: string;
  } | null;
  readonly stepStarted: number;
  readonly stepEnded: number;
  readonly taskStartedAt: number | null;
  readonly showDoneFlash: boolean;
}

export type DesktopAppMode = 'assistant' | 'studio';

export interface DesktopOpenModePayload {
  readonly mode: DesktopAppMode;
}

contextBridge.exposeInMainWorld('asf', {
  version: '0.1.0',
  cli: {
    detect: (): Promise<CliAgentDescriptor[]> => ipcRenderer.invoke('cli:detect'),
    run: (request: CliRunRequest): void => {
      ipcRenderer.send('cli:run', request);
    },
    cancel: (requestId: string): void => {
      ipcRenderer.send('cli:cancel', requestId);
    },
    onEvent: (handler: (ev: CliEvent) => void): (() => void) => {
      const wrapped = (_e: unknown, ev: CliEvent): void => handler(ev);
      ipcRenderer.on('cli:event', wrapped);
      return () => {
        ipcRenderer.removeListener('cli:event', wrapped);
      };
    },
  },
  desktop: {
    onQuickAskOpen: (handler: (payload: QuickAskOpenPayload) => void): (() => void) => {
      const wrapped = (_e: unknown, payload: QuickAskOpenPayload): void => handler(payload);
      ipcRenderer.on('quick-ask:open', wrapped);
      return () => {
        ipcRenderer.removeListener('quick-ask:open', wrapped);
      };
    },
    onNotificationClick: (
      handler: (payload: CliNotificationClickPayload) => void,
    ): (() => void) => {
      const wrapped = (_e: unknown, payload: CliNotificationClickPayload): void =>
        handler(payload);
      ipcRenderer.on('cli:notification-click', wrapped);
      return () => {
        ipcRenderer.removeListener('cli:notification-click', wrapped);
      };
    },
    closeQuickAsk: (): void => {
      ipcRenderer.send('desktop:close-quick-ask');
    },
    showMainWindow: (): void => {
      ipcRenderer.send('desktop:show-main');
    },
    openQuickAsk: (): void => {
      ipcRenderer.send('desktop:open-quick-ask');
    },
    toggleChatWindow: (contextText = ''): void => {
      ipcRenderer.send('desktop:toggle-chat', contextText);
    },
    hideChatWindow: (): void => {
      ipcRenderer.send('desktop:hide-chat');
    },
    openAssistantChat: (contextText = ''): void => {
      ipcRenderer.send('desktop:open-assistant-chat', contextText);
    },
    setQuickAskPinned: (pinned: boolean): void => {
      ipcRenderer.send('desktop:quick-ask-set-pinned', pinned);
    },
    onChatOpen: (
      handler: (payload: {
        contextText: string;
        screenshotPath?: string;
        screenshotWidth?: number;
        screenshotHeight?: number;
        ocrText?: string;
      }) => void,
    ): (() => void) => {
      const wrapped = (
        _e: unknown,
        payload: {
          contextText: string;
          screenshotPath?: string;
          screenshotWidth?: number;
          screenshotHeight?: number;
          ocrText?: string;
        },
      ): void => handler(payload);
      ipcRenderer.on('chat:open', wrapped);
      return () => {
        ipcRenderer.removeListener('chat:open', wrapped);
      };
    },
    setIslandSize: (size: { width: number; height: number }): void => {
      ipcRenderer.send('desktop:island-resize', size);
    },
    onOpenMode: (handler: (payload: DesktopOpenModePayload) => void): (() => void) => {
      const wrapped = (_e: unknown, payload: DesktopOpenModePayload): void => handler(payload);
      ipcRenderer.on('desktop:open-mode', wrapped);
      return () => {
        ipcRenderer.removeListener('desktop:open-mode', wrapped);
      };
    },
    setAppWindowMode: (mode: DesktopAppMode): void => {
      ipcRenderer.send('desktop:set-window-mode', mode);
    },
    openMode: (mode: DesktopAppMode): void => {
      ipcRenderer.send('desktop:open-mode', { mode });
    },
    openStudioNav: (nav: string): void => {
      ipcRenderer.send('desktop:open-studio-nav', { nav });
    },
    onOpenStudioNav: (handler: (payload: { nav: string }) => void): (() => void) => {
      const wrapped = (_e: unknown, payload: { nav: string }): void => handler(payload);
      ipcRenderer.on('desktop:open-studio-nav', wrapped);
      return () => {
        ipcRenderer.removeListener('desktop:open-studio-nav', wrapped);
      };
    },
    platform: process.platform,
    showIslandContextMenu: (): void => {
      ipcRenderer.send('island:context-menu');
    },
    onShutterFlash: (handler: () => void): (() => void) => {
      const wrapped = (): void => handler();
      ipcRenderer.on('island:shutter-flash', wrapped);
      return () => ipcRenderer.removeListener('island:shutter-flash', wrapped);
    },
    onTransientLabel: (
      handler: (payload: { text: string; durationMs?: number }) => void,
    ): (() => void) => {
      const wrapped = (_e: unknown, payload: { text: string; durationMs?: number }): void =>
        handler(payload);
      ipcRenderer.on('island:transient-label', wrapped);
      return () => ipcRenderer.removeListener('island:transient-label', wrapped);
    },
  },
  responseSummary: {
    getState: (): Promise<ResponseSummarySnapshot> =>
      ipcRenderer.invoke('response-summary:getState'),
    dismiss: (): Promise<ResponseSummarySnapshot> =>
      ipcRenderer.invoke('response-summary:dismiss'),
    copy: (): Promise<ResponseSummarySnapshot> => ipcRenderer.invoke('response-summary:copy'),
    hover: (hovering: boolean): void => {
      ipcRenderer.send('response-summary:hover', hovering);
    },
    onState: (handler: (snap: ResponseSummarySnapshot) => void): (() => void) => {
      const wrapped = (_e: unknown, snap: ResponseSummarySnapshot): void => handler(snap);
      ipcRenderer.on('response-summary:state', wrapped);
      return () => ipcRenderer.removeListener('response-summary:state', wrapped);
    },
  },
  permission: {
    getState: (): Promise<PermissionUiSnapshot> => ipcRenderer.invoke('permission:getState'),
    getPrefs: (): Promise<{ permissionUiEnabled: boolean; permissionHookPort: number }> =>
      ipcRenderer.invoke('permission:getPrefs'),
    setEnabled: (enabled: boolean): Promise<PermissionUiSnapshot> =>
      ipcRenderer.invoke('permission:setEnabled', enabled),
    decide: (requestId: string, decision: PermissionDecision): Promise<PermissionUiSnapshot> =>
      ipcRenderer.invoke('permission:decide', requestId, decision),
    answerQuestion: (requestId: string, answers: string[][]): Promise<PermissionUiSnapshot> =>
      ipcRenderer.invoke('permission:answerQuestion', requestId, answers),
    rejectQuestion: (requestId: string): Promise<PermissionUiSnapshot> =>
      ipcRenderer.invoke('permission:rejectQuestion', requestId),
    onState: (handler: (snap: PermissionUiSnapshot) => void): (() => void) => {
      const wrapped = (_e: unknown, snap: PermissionUiSnapshot): void => handler(snap);
      ipcRenderer.on('permission:state', wrapped);
      return () => ipcRenderer.removeListener('permission:state', wrapped);
    },
    getConnectionStatus: (): Promise<ConnectionSnapshot> =>
      ipcRenderer.invoke('connection:getStatus'),
    checkConnection: (cliId?: string): Promise<ConnectionSnapshot> =>
      ipcRenderer.invoke('connection:check', cliId),
    onConnectionStatus: (handler: (snap: ConnectionSnapshot) => void): (() => void) => {
      const wrapped = (_e: unknown, snap: ConnectionSnapshot): void => handler(snap);
      ipcRenderer.on('connection:status', wrapped);
      return () => ipcRenderer.removeListener('connection:status', wrapped);
    },
  },
  assistant: {
    getState: (): Promise<AssistantStoreState> => ipcRenderer.invoke('assistant:getState'),
    setActiveSlot: (slot: number): Promise<AssistantStoreState> =>
      ipcRenderer.invoke('assistant:setActiveSlot', slot),
    getThreadBySlot: (slot: number): Promise<AssistantThread | undefined> =>
      ipcRenderer.invoke('assistant:getThreadBySlot', slot),
    createThread: (input: CreateAssistantThreadInput): Promise<AssistantThread> =>
      ipcRenderer.invoke('assistant:createThread', input),
    appendMessage: (input: AppendAssistantMessageInput): Promise<AssistantMessage | null> =>
      ipcRenderer.invoke('assistant:appendMessage', input),
    patchMessage: (input: PatchAssistantMessageInput): Promise<void> =>
      ipcRenderer.invoke('assistant:patchMessage', input),
    patchThread: (
      threadId: string,
      patch: Partial<Pick<AssistantThread, 'status' | 'title' | 'sessionId' | 'cliRequestId'>>,
    ): Promise<AssistantThread | undefined> =>
      ipcRenderer.invoke('assistant:patchThread', threadId, patch),
    setThreadStatus: (threadId: string, status: AssistantThreadStatus): Promise<void> =>
      ipcRenderer.invoke('assistant:setThreadStatus', threadId, status),
    getRuntime: (): Promise<AssistantRuntimeSnapshot> =>
      ipcRenderer.invoke('assistant:getRuntime'),
    onRuntime: (handler: (snapshot: AssistantRuntimeSnapshot) => void): (() => void) => {
      const wrapped = (_e: unknown, snapshot: AssistantRuntimeSnapshot): void => handler(snapshot);
      ipcRenderer.on('assistant:runtime', wrapped);
      return () => {
        ipcRenderer.removeListener('assistant:runtime', wrapped);
      };
    },
    onState: (handler: (state: AssistantStoreState) => void): (() => void) => {
      const wrapped = (_e: unknown, state: AssistantStoreState): void => handler(state);
      ipcRenderer.on('assistant:state', wrapped);
      return () => {
        ipcRenderer.removeListener('assistant:state', wrapped);
      };
    },
    onExpand: (handler: (payload: IslandExpandPayload) => void): (() => void) => {
      const wrapped = (_e: unknown, payload: IslandExpandPayload): void => handler(payload);
      ipcRenderer.on('island:expand', wrapped);
      return () => {
        ipcRenderer.removeListener('island:expand', wrapped);
      };
    },
  },
  quickAsk: {
    submitFromOverlay: (payload: QuickAskSubmitPayload): void => {
      ipcRenderer.send('desktop:quick-ask-submit', payload);
    },
    onSubmit: (handler: (payload: QuickAskSubmitPayload) => void): (() => void) => {
      const wrapped = (_e: unknown, payload: QuickAskSubmitPayload): void => handler(payload);
      ipcRenderer.on('quick-ask:submit', wrapped);
      return () => {
        ipcRenderer.removeListener('quick-ask:submit', wrapped);
      };
    },
  },
  runtime: {
    list: (): Promise<RuntimeDescriptor[]> => ipcRenderer.invoke('runtime:list'),
    refresh: (): Promise<RuntimeDescriptor[]> => ipcRenderer.invoke('runtime:refresh'),
  },
  pin: {
    getState: (): Promise<import('../shared/pin-types').PinStoreSnapshot> =>
      ipcRenderer.invoke('pin:getState'),
    add: (input: {
      content: string;
      modeLabel?: string;
      title?: string;
      sourceMessageId?: string;
    }): Promise<import('../shared/pin-types').PinAddResult> =>
      ipcRenderer.invoke('pin:add', input),
    remove: (pinId: string): Promise<import('../shared/pin-types').PinStoreSnapshot> =>
      ipcRenderer.invoke('pin:remove', pinId),
    getById: (pinId: string): Promise<import('../shared/pin-types').PinCard | undefined> =>
      ipcRenderer.invoke('pin:getById', pinId),
    openInChat: (content: string): void => {
      ipcRenderer.send('pin:openInChat', content);
    },
    closeWindow: (): void => {
      ipcRenderer.send('pin:closeWindow');
    },
    onState: (
      handler: (snap: import('../shared/pin-types').PinStoreSnapshot) => void,
    ): (() => void) => {
      const wrapped = (_e: unknown, snap: import('../shared/pin-types').PinStoreSnapshot): void =>
        handler(snap);
      ipcRenderer.on('pin:state', wrapped);
      return () => ipcRenderer.removeListener('pin:state', wrapped);
    },
  },
  opencode: {
    getState: (): Promise<import('./opencode-server').OpenCodeServerState> =>
      ipcRenderer.invoke('opencode:getState'),
    start: (): Promise<import('./opencode-server').OpenCodeServerState> =>
      ipcRenderer.invoke('opencode:start'),
    stop: (): Promise<import('./opencode-server').OpenCodeServerState> =>
      ipcRenderer.invoke('opencode:stop'),
    restart: (): Promise<import('./opencode-server').OpenCodeServerState> =>
      ipcRenderer.invoke('opencode:restart'),
  },
  hermes: {
    getPrefs: (): Promise<import('./hermes-preferences').HermesPreferences> =>
      ipcRenderer.invoke('hermes:getPrefs'),
    setHotkeys: (
      hotkeys: Partial<import('./hermes-preferences').HermesHotkeyBindings>,
    ): Promise<import('./hermes-preferences').HermesPreferences> =>
      ipcRenderer.invoke('hermes:setHotkeys', hotkeys),
  },
  persistence: {
    migrate: (): Promise<void> => ipcRenderer.invoke('persistence:migrate'),
    loadSessions: (): Promise<SwarmSession[]> => ipcRenderer.invoke('persistence:loadSessions'),
    saveSession: (session: SwarmSession): Promise<void> =>
      ipcRenderer.invoke('persistence:saveSession', session),
    deleteSession: (sessionId: SessionId): Promise<void> =>
      ipcRenderer.invoke('persistence:deleteSession', sessionId),
    listWorkItems: (): Promise<WorkItem[]> => ipcRenderer.invoke('persistence:listWorkItems'),
    createWorkItem: (input: CreateWorkItemInput): Promise<WorkItem> =>
      ipcRenderer.invoke('persistence:createWorkItem', input),
    updateWorkItem: (id: WorkItemId, patch: WorkItemPatch): Promise<WorkItem> =>
      ipcRenderer.invoke('persistence:updateWorkItem', id, patch),
    getWorkItem: (id: WorkItemId): Promise<WorkItem | undefined> =>
      ipcRenderer.invoke('persistence:getWorkItem', id),
    getWorkItemBySessionId: (sessionId: SessionId): Promise<WorkItem | undefined> =>
      ipcRenderer.invoke('persistence:getWorkItemBySessionId', sessionId),
    appendActivity: (event: ActivityEvent): Promise<void> =>
      ipcRenderer.invoke('persistence:appendActivity', event),
    listActivities: (limit: number): Promise<ActivityEvent[]> =>
      ipcRenderer.invoke('persistence:listActivities', limit),
    flush: (): Promise<void> => ipcRenderer.invoke('persistence:flush'),
    createWakeupJob: (input: CreateWakeupJobInput): Promise<WakeupJob> =>
      ipcRenderer.invoke('persistence:createWakeupJob', input),
    updateWakeupJob: (id: WakeupJobId, patch: WakeupJobPatch): Promise<WakeupJob> =>
      ipcRenderer.invoke('persistence:updateWakeupJob', id, patch),
    deleteWakeupJob: (id: WakeupJobId): Promise<void> =>
      ipcRenderer.invoke('persistence:deleteWakeupJob', id),
    listWakeupJobs: (): Promise<WakeupJob[]> => ipcRenderer.invoke('persistence:listWakeupJobs'),
    listDueWakeupJobs: (at: number): Promise<WakeupJob[]> =>
      ipcRenderer.invoke('persistence:listDueWakeupJobs', at),
    rescheduleWakeupJob: (id: WakeupJobId, nextRunAt: number): Promise<void> =>
      ipcRenderer.invoke('persistence:rescheduleWakeupJob', id, nextRunAt),
  },
});
