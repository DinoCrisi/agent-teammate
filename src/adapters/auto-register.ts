/**
 * Production bootstrap for adapter auto-discovery.
 *
 * Uses Vite/Vitest's `import.meta.glob` to harvest every default-exported
 * {@link AgentAdapterFactory} under `src/adapters/impl/` at build time
 * and feeds them into a fresh {@link AdapterRegistry}.
 *
 * Keep this file small and side-effect-free: tests that need a registry
 * with controlled contents should call {@link createAdapterRegistry} +
 * {@link loadAdaptersFromModules} directly with a hand-crafted module map
 * rather than going through this entry point.
 *
 * Validates: Requirements 11.4
 */

import {
  createAdapterRegistry,
  loadAdaptersFromModules,
  type AdapterModule,
  type AdapterRegistry,
} from './registry';

/**
 * Build a registry seeded with every adapter module under `./impl/`.
 *
 * `import.meta.glob` is resolved at build time by Vite/Vitest, so adding
 * a new file under `src/adapters/impl/` is sufficient — no orchestration
 * code change is required (Requirement 11.4).
 */
export function createAutoRegisteredRegistry(): AdapterRegistry {
  // The `as` cast is sound because every adapter file declared by the
  // glob conforms to the AdapterModule shape (default export = factory).
  const modules = import.meta.glob('./impl/*.ts', { eager: true }) as Record<
    string,
    AdapterModule
  >;
  const registry = createAdapterRegistry();
  loadAdaptersFromModules(registry, modules);
  return registry;
}
