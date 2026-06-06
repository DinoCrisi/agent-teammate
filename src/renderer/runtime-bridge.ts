/**
 * Renderer-side runtime IPC bridge.
 */

import type { RuntimeDescriptor } from '../shared/types';

interface AsfRuntimeBridge {
  runtime: {
    list(): Promise<RuntimeDescriptor[]>;
    refresh(): Promise<RuntimeDescriptor[]>;
  };
}

function bridge(): AsfRuntimeBridge | null {
  const w = globalThis as unknown as { asf?: AsfRuntimeBridge };
  return w.asf ?? null;
}

export function isRuntimeBridgeAvailable(): boolean {
  return bridge() !== null;
}

export async function listRuntimes(): Promise<RuntimeDescriptor[]> {
  const b = bridge();
  if (b === null) return [];
  return b.runtime.list();
}

export async function refreshRuntimes(): Promise<RuntimeDescriptor[]> {
  const b = bridge();
  if (b === null) return [];
  return b.runtime.refresh();
}
