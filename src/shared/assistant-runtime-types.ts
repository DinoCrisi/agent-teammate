/**
 * Assistant runtime events — mirrors HermesPet NotificationCenter task/tool schema.
 */

import type { ToolKind } from './tool-kind';

export interface ToolStartedPayload {
  readonly id: string;
  readonly name: string;
  readonly arg: string;
  readonly filePath: string;
  readonly kind: ToolKind;
}

export interface AssistantRuntimeSnapshot {
  readonly taskActive: boolean;
  readonly currentTool: ToolStartedPayload | null;
  readonly stepStarted: number;
  readonly stepEnded: number;
  readonly taskStartedAt: number | null;
  /** Brief "搞定！" flash after successful task finish. */
  readonly showDoneFlash: boolean;
}

export const EMPTY_ASSISTANT_RUNTIME: AssistantRuntimeSnapshot = {
  taskActive: false,
  currentTool: null,
  stepStarted: 0,
  stepEnded: 0,
  taskStartedAt: null,
  showDoneFlash: false,
};

export type AssistantRuntimeEvent =
  | { readonly type: 'task-started'; readonly requestId: string }
  | { readonly type: 'task-finished'; readonly requestId: string; readonly success: boolean }
  | { readonly type: 'tool-started'; readonly requestId: string; readonly tool: ToolStartedPayload }
  | { readonly type: 'tool-ended'; readonly requestId: string; readonly toolId: string };
