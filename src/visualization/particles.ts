/**
 * Particle bookkeeping for the swarm visualization.
 *
 * Lives outside the React tree so we can both (a) hook the message bus
 * imperatively in `<SwarmCanvas>` and (b) drive deterministic property
 * tests against the same data structure.
 *
 * Validates: Requirements 8.3
 */

import type { MessageBus, Unsubscribe } from '../message-bus';
import type { AgentName, SwarmMessage } from '../shared/types';
import type { VisualizationParticle } from './model';

export interface ParticleSpawn {
  readonly from: AgentName;
  readonly to: AgentName;
  readonly startedAt: number;
}

export interface ParticleStoreOptions {
  /**
   * Wall-clock millis a particle remains alive. After this it is
   * dropped on the next `prune` call. Defaults to 1500ms.
   */
  readonly lifetimeMs?: number;
  /**
   * Identifier source. Each call must yield a unique non-empty string.
   * Defaults to a monotonic `p-<n>` counter.
   */
  readonly idGenerator?: () => string;
}

/**
 * Mutable, in-memory store of currently-alive particles. Pure data —
 * the renderer reads `list()` each frame.
 */
export class ParticleStore {
  private readonly particles: VisualizationParticle[] = [];
  private readonly lifetimeMs: number;
  private readonly idGenerator: () => string;

  constructor(options: ParticleStoreOptions = {}) {
    this.lifetimeMs = options.lifetimeMs ?? 1500;
    this.idGenerator = options.idGenerator ?? defaultIdGenerator();
  }

  /** Spawn a new particle for the given send. Returns the new particle. */
  spawn(spec: ParticleSpawn): VisualizationParticle {
    const particle: VisualizationParticle = {
      id: this.idGenerator(),
      from: spec.from,
      to: spec.to,
      startedAt: spec.startedAt,
    };
    this.particles.push(particle);
    return particle;
  }

  /**
   * Convenience: spawn from a {@link SwarmMessage}. Property 23
   * requires *exactly one* particle per published message, with
   * `from`/`to` matching the message's sender/receiver.
   */
  spawnFromMessage(msg: SwarmMessage): VisualizationParticle {
    return this.spawn({
      from: msg.sender,
      to: msg.receiver,
      startedAt: msg.timestamp,
    });
  }

  /** Drop particles older than `lifetimeMs`. */
  prune(now: number): void {
    const cutoff = now - this.lifetimeMs;
    let i = 0;
    while (i < this.particles.length) {
      const p = this.particles[i]!;
      if (p.startedAt < cutoff) {
        this.particles.splice(i, 1);
      } else {
        i += 1;
      }
    }
  }

  /** Defensive copy of the live particle list. */
  list(): readonly VisualizationParticle[] {
    return this.particles.slice();
  }

  /** Number of live particles. */
  size(): number {
    return this.particles.length;
  }

  /** Remove every particle. */
  clear(): void {
    this.particles.length = 0;
  }
}

function defaultIdGenerator(): () => string {
  let counter = 0;
  return () => {
    counter += 1;
    return `p-${counter}`;
  };
}

// ---------------------------------------------------------------------------
// Bus binding
// ---------------------------------------------------------------------------

export interface BindOptions {
  /** Optional callback invoked after each spawn — useful for re-renders. */
  readonly onSpawn?: (particle: VisualizationParticle) => void;
}

/**
 * Subscribe `store` to every published message on `bus`. Each published
 * message spawns exactly one particle whose `from`/`to` mirror the
 * message's sender/receiver (Property 23 / Requirement 8.3).
 *
 * Returns the bus unsubscribe handle so the caller can detach when the
 * canvas unmounts.
 */
export function bindBusToStore(
  bus: MessageBus,
  store: ParticleStore,
  options: BindOptions = {},
): Unsubscribe {
  return bus.subscribe({}, (msg: SwarmMessage) => {
    const particle = store.spawnFromMessage(msg);
    options.onSpawn?.(particle);
  });
}
