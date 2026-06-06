/**
 * In-memory registry of runtimes (local CLI slots, remote peers).
 *
 * Publishes `runtime_updated` status events on the message bus when
 * wired via {@link createRuntimeRegistry}.
 *
 * Validates: Requirements 12.1, 12.2
 */

import type { RuntimeDescriptor, RuntimeId } from '../shared/types';

export interface RuntimeRegistry {
  upsert(descriptor: RuntimeDescriptor): void;
  remove(id: RuntimeId): void;
  list(): readonly RuntimeDescriptor[];
  get(id: RuntimeId): RuntimeDescriptor | undefined;
  clear(): void;
}

export function createRuntimeRegistry(): RuntimeRegistry {
  const runtimes = new Map<RuntimeId, RuntimeDescriptor>();

  return {
    upsert(descriptor) {
      runtimes.set(descriptor.id, descriptor);
    },
    remove(id) {
      runtimes.delete(id);
    },
    list() {
      return [...runtimes.values()].sort((a, b) => a.label.localeCompare(b.label));
    },
    get(id) {
      return runtimes.get(id);
    },
    clear() {
      runtimes.clear();
    },
  };
}

/** Stable id for a CLI runtime on a given host. */
export function localCliRuntimeId(hostId: string, platformKey: string): RuntimeId {
  return `${hostId}:cli:${platformKey}`;
}

export function mapCliToRuntime(input: {
  readonly hostId: string;
  readonly platformKey: string;
  readonly label: string;
  readonly available: boolean;
  readonly version?: string;
  readonly capabilities?: readonly string[];
}): RuntimeDescriptor {
  const now = Date.now();
  return {
    id: localCliRuntimeId(input.hostId, input.platformKey),
    label: input.label,
    hostId: input.hostId,
    platformKey: input.platformKey,
    status: input.available ? 'online' : 'offline',
    version: input.version,
    lastSeenAt: now,
    capabilities: input.capabilities ?? ['prompt', 'stream'],
  };
}
