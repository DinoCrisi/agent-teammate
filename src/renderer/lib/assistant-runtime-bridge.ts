/**
 * Renderer hook for HermesPet-style task/tool runtime (island + header strip).
 */

import { useEffect, useState } from 'react';
import type { AssistantRuntimeSnapshot } from '../../shared/assistant-runtime-types';
import { EMPTY_ASSISTANT_RUNTIME } from '../../shared/assistant-runtime-types';
import { displayToolArg } from '../../shared/tool-arg-summary';
import { toolKindVerb } from '../../shared/tool-kind';

interface AssistantRuntimeBridge {
  getRuntime(): Promise<AssistantRuntimeSnapshot>;
  onRuntime(handler: (snapshot: AssistantRuntimeSnapshot) => void): () => void;
}

function bridge(): AssistantRuntimeBridge | null {
  const w = globalThis as unknown as {
    asf?: { assistant?: AssistantRuntimeBridge };
  };
  return w.asf?.assistant ?? null;
}

export function useAssistantRuntime(): AssistantRuntimeSnapshot {
  const [runtime, setRuntime] = useState<AssistantRuntimeSnapshot>(EMPTY_ASSISTANT_RUNTIME);

  useEffect(() => {
    const b = bridge();
    if (b === null) return;
    let cancelled = false;
    void b.getRuntime().then((snap) => {
      if (!cancelled) setRuntime(snap);
    });
    const unsub = b.onRuntime(setRuntime);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return runtime;
}

/** Build status line for island / header — HermesPet PetHeaderStrip.statusText */
export function formatRuntimeStatusText(
  runtime: AssistantRuntimeSnapshot,
  fallbackIdle = '在这呢',
): string {
  if (runtime.showDoneFlash) return '搞定！';
  if (runtime.currentTool !== null) {
    const verb = toolKindVerb(runtime.currentTool.kind);
    const argShort = displayToolArg(runtime.currentTool.arg);
    if (argShort.length === 0) return verb;
    return `${verb} · ${argShort}`;
  }
  if (runtime.taskActive) return '思考中…';
  return fallbackIdle;
}

export function formatRuntimeStepText(runtime: AssistantRuntimeSnapshot): string | null {
  if (runtime.stepStarted < 2) return null;
  const current = Math.min(runtime.stepEnded + 1, runtime.stepStarted);
  return `${current}/${runtime.stepStarted}`;
}

export function runtimeElapsedSeconds(runtime: AssistantRuntimeSnapshot): number | null {
  if (runtime.taskStartedAt === null) return null;
  const sec = Math.floor((Date.now() - runtime.taskStartedAt) / 1000);
  return sec >= 10 ? sec : null;
}

/** Re-render once per second while a CLI task is active (elapsed timer on island). */
export function useRuntimeTick(active: boolean): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [active]);
}
