/**
 * Adapter registry with file-system auto-discovery hooks.
 *
 * Responsibilities (Requirements 5.2, 11.4):
 *   - Hold the live set of registered {@link AgentAdapter}s keyed by
 *     {@link PlatformId}.
 *   - Accept either pre-built adapters (`register`) or factory modules
 *     (`registerFactory`, {@link loadAdaptersFromModules}).
 *   - Provide a glob-agnostic ingestion path so the registry can be
 *     exercised in unit and property tests without bundler help.
 *
 * The companion file `auto-register.ts` is the production entry point;
 * it uses Vite/Vitest's `import.meta.glob` to harvest the modules under
 * `src/adapters/impl/` and feeds them into {@link loadAdaptersFromModules}.
 *
 * Property 36 ("New adapter files auto-register") is tested by feeding
 * synthetic module maps into {@link loadAdaptersFromModules} and asserting
 * the resulting `list()` contains every produced platform.
 *
 * Validates: Requirements 5.2, 11.4
 */

import type { PlatformId } from '../shared/types';
import {
  AdapterError,
  isAgentAdapter,
  normalizeAdapterError,
  type AgentAdapter,
  type AgentAdapterFactory,
  type AgentCapabilities,
} from './types';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Lightweight description returned from {@link AdapterRegistry.list}.
 * Carries enough information for the orchestration engine to pick an
 * adapter for a given {@link AgentConfig}, without exposing the live
 * adapter instance to callers that should not invoke it directly.
 */
export interface AgentDescriptor {
  readonly platform: PlatformId;
  readonly capabilities: AgentCapabilities;
}

/**
 * Shape of a module under `src/adapters/impl/`. Each file `default-exports`
 * an {@link AgentAdapterFactory}; modules whose default export is not a
 * function are silently skipped during auto-registration so that helpers
 * (e.g. type-only files) can coexist with real adapter implementations.
 */
export interface AdapterModule {
  readonly default?: AgentAdapterFactory | unknown;
}

/**
 * Registry surface. The orchestration engine consumes this contract
 * exclusively, never the concrete `Map` underneath it.
 *
 * `get` looks up by {@link PlatformId} — that is the only stable key
 * an adapter can guarantee. Mapping `AgentConfig.platform` → adapter
 * is the responsibility of the orchestration layer.
 */
export interface AdapterRegistry {
  /** Register a pre-built adapter. Replaces any prior adapter on the same platform. */
  register(adapter: AgentAdapter): void;
  /**
   * Invoke a factory with `config` and register the resulting adapter.
   * Returns the produced adapter. Errors thrown by the factory are
   * normalized to {@link AdapterError} (Requirement 5.4).
   */
  registerFactory(
    factory: AgentAdapterFactory,
    config?: Readonly<Record<string, unknown>>,
  ): AgentAdapter;
  /** Look up the adapter registered for `platform`, if any. */
  get(platform: PlatformId): AgentAdapter | undefined;
  /** Whether an adapter is registered for `platform`. */
  has(platform: PlatformId): boolean;
  /** Snapshot every registered adapter's descriptor. */
  list(): readonly AgentDescriptor[];
  /** Number of currently registered adapters. */
  size(): number;
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

/**
 * Build an empty {@link AdapterRegistry}.
 *
 * Each call returns an isolated registry instance so tests can compose
 * scenarios without sharing global state.
 */
export function createAdapterRegistry(): AdapterRegistry {
  const adapters = new Map<PlatformId, AgentAdapter>();

  const registry: AdapterRegistry = {
    register(adapter: AgentAdapter): void {
      if (!isAgentAdapter(adapter)) {
        throw new AdapterError(
          'register: value does not satisfy the AgentAdapter contract',
        );
      }
      adapters.set(adapter.platform, adapter);
    },

    registerFactory(
      factory: AgentAdapterFactory,
      config?: Readonly<Record<string, unknown>>,
    ): AgentAdapter {
      if (typeof factory !== 'function') {
        throw new AdapterError('registerFactory: factory must be a function');
      }
      let adapter: AgentAdapter;
      try {
        adapter = factory(config);
      } catch (err) {
        // Funnel construction failures through the same normalization
        // path adapters use for runtime errors (Property 17).
        throw normalizeAdapterError(err);
      }
      registry.register(adapter);
      return adapter;
    },

    get(platform: PlatformId): AgentAdapter | undefined {
      return adapters.get(platform);
    },

    has(platform: PlatformId): boolean {
      return adapters.has(platform);
    },

    list(): readonly AgentDescriptor[] {
      const out: AgentDescriptor[] = [];
      for (const a of adapters.values()) {
        out.push({ platform: a.platform, capabilities: a.getCapabilities() });
      }
      return out;
    },

    size(): number {
      return adapters.size;
    },
  };

  return registry;
}

// ---------------------------------------------------------------------------
// Module-map ingestion (the Property-36 entry point)
// ---------------------------------------------------------------------------

/**
 * Register every default-exported {@link AgentAdapterFactory} found in
 * `modules` into `registry`.
 *
 * `modules` is the same shape Vite's `import.meta.glob('./impl/*.ts',
 * { eager: true })` produces — a map from file path to module object.
 * Modules whose default export is not a function are silently skipped
 * (so type-only or helper files in `impl/` do not break the loader).
 *
 * Failures from individual factories are wrapped in an {@link AdapterError}
 * that records the offending path as the cause's metadata.
 *
 * Returns the registry for convenient chaining.
 *
 * Validates: Requirements 11.4
 */
export function loadAdaptersFromModules(
  registry: AdapterRegistry,
  modules: Readonly<Record<string, AdapterModule>>,
): AdapterRegistry {
  // Sort so loading order is deterministic regardless of glob ordering.
  // This makes "last write wins" predictable for tests.
  const paths = Object.keys(modules).sort();
  for (const path of paths) {
    const mod = modules[path];
    if (mod === undefined) continue;
    const factory = mod.default;
    if (typeof factory !== 'function') {
      // Helper / type-only module — skip silently per docs above.
      continue;
    }
    try {
      registry.registerFactory(factory as AgentAdapterFactory);
    } catch (err) {
      throw new AdapterError(`failed to load adapter from ${path}`, {
        cause: err,
      });
    }
  }
  return registry;
}
