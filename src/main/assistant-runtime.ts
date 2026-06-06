/**
 * Aggregates CLI task/tool lifecycle and broadcasts to all Hermes windows.
 */

import type {
  AssistantRuntimeSnapshot,
  ToolStartedPayload,
} from '../shared/assistant-runtime-types';
import { EMPTY_ASSISTANT_RUNTIME } from '../shared/assistant-runtime-types';

interface TaskRuntime {
  stepStarted: number;
  stepEnded: number;
  currentTool: ToolStartedPayload | null;
  startedAt: number;
}

let broadcast: ((snapshot: AssistantRuntimeSnapshot) => void) | null = null;
let doneFlashTimer: ReturnType<typeof setTimeout> | null = null;
let showDoneFlash = false;

const tasks = new Map<string, TaskRuntime>();

export function setAssistantRuntimeBroadcaster(
  fn: (snapshot: AssistantRuntimeSnapshot) => void,
): void {
  broadcast = fn;
  fn(getAssistantRuntimeSnapshot());
}

function emit(): void {
  broadcast?.(getAssistantRuntimeSnapshot());
}

function pickPrimaryTask(): TaskRuntime | null {
  let best: TaskRuntime | null = null;
  for (const task of tasks.values()) {
    if (task.currentTool !== null) return task;
    if (best === null || task.startedAt > best.startedAt) best = task;
  }
  return best;
}

export function getAssistantRuntimeSnapshot(): AssistantRuntimeSnapshot {
  const primary = pickPrimaryTask();
  if (primary === null && tasks.size === 0) {
    return {
      ...EMPTY_ASSISTANT_RUNTIME,
      showDoneFlash,
    };
  }
  const agg = { stepStarted: 0, stepEnded: 0, currentTool: null as ToolStartedPayload | null, startedAt: null as number | null };
  for (const t of tasks.values()) {
    agg.stepStarted += t.stepStarted;
    agg.stepEnded += t.stepEnded;
    if (t.currentTool !== null) agg.currentTool = t.currentTool;
    if (agg.startedAt === null || t.startedAt < agg.startedAt) agg.startedAt = t.startedAt;
  }
  if (primary !== null) {
    agg.currentTool = primary.currentTool ?? agg.currentTool;
  }
  return {
    taskActive: tasks.size > 0,
    currentTool: agg.currentTool,
    stepStarted: agg.stepStarted,
    stepEnded: agg.stepEnded,
    taskStartedAt: agg.startedAt,
    showDoneFlash,
  };
}

export function onAssistantTaskStarted(requestId: string): void {
  showDoneFlash = false;
  if (doneFlashTimer !== null) {
    clearTimeout(doneFlashTimer);
    doneFlashTimer = null;
  }
  tasks.set(requestId, {
    stepStarted: 0,
    stepEnded: 0,
    currentTool: null,
    startedAt: Date.now(),
  });
  emit();
}

export function onAssistantToolStarted(requestId: string, tool: ToolStartedPayload): void {
  let task = tasks.get(requestId);
  if (task === undefined) {
    onAssistantTaskStarted(requestId);
    task = tasks.get(requestId)!;
  }
  task.stepStarted += 1;
  task.currentTool = tool;
  emit();
}

export function onAssistantToolEnded(requestId: string, _toolId: string): void {
  const task = tasks.get(requestId);
  if (task === undefined) return;
  task.stepEnded += 1;
  emit();
}

export function onAssistantTaskFinished(requestId: string, success: boolean): void {
  tasks.delete(requestId);
  if (success && tasks.size === 0) {
    showDoneFlash = true;
    emit();
    doneFlashTimer = setTimeout(() => {
      showDoneFlash = false;
      doneFlashTimer = null;
      emit();
    }, 900);
    return;
  }
  emit();
}

export function resetAssistantRuntime(): void {
  tasks.clear();
  showDoneFlash = false;
  if (doneFlashTimer !== null) {
    clearTimeout(doneFlashTimer);
    doneFlashTimer = null;
  }
  emit();
}
