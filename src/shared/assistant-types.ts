/**
 * Shared types for HermesPet-style assistant threads (island + studio).
 */

export type AssistantThreadStatus = 'idle' | 'streaming' | 'done' | 'error';

export type AssistantMessageRole = 'user' | 'assistant' | 'system';

export interface AssistantMessage {
  readonly id: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
  readonly createdAt: number;
}

/** Engine target: coordinator session or CLI agent name (e.g. @claude). */
export type AssistantEngineTarget = 'coordinator' | string;

export interface AssistantThread {
  readonly id: string;
  /** 0–7 parallel slot (HermesPet ⌘1–8). */
  readonly slotIndex: number;
  readonly engineId: AssistantEngineTarget;
  engineLocked: boolean;
  title: string;
  messages: AssistantMessage[];
  status: AssistantThreadStatus;
  /** Linked swarm session when engine is coordinator. */
  sessionId?: string;
  /** Linked agent name for CLI chat threads. */
  agentName?: string;
  cliRequestId?: string;
  readonly createdAt: number;
  updatedAt: number;
}

export interface AssistantStoreState {
  readonly threads: readonly AssistantThread[];
  readonly activeSlot: number;
}

export const ASSISTANT_MAX_SLOTS = 8;

export interface CreateAssistantThreadInput {
  readonly slotIndex?: number;
  readonly engineId: AssistantEngineTarget;
  readonly title?: string;
}

export interface AppendAssistantMessageInput {
  readonly threadId: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
}

export interface PatchAssistantMessageInput {
  readonly threadId: string;
  readonly messageId: string;
  readonly content: string;
  /** When false, broadcast without writing disk (streaming chunks). */
  readonly persist?: boolean;
}
