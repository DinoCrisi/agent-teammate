import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import {
  AdapterError,
  isAgentAdapter,
  isAgentOutput,
  type AgentAdapter,
  type AgentAdapterFactory,
  type AgentInput,
  type AgentOutput,
  type AgentCapabilities,
} from './types';
import {
  createAdapterRegistry,
  loadAdaptersFromModules,
  type AdapterModule,
} from './registry';
import { createStubAdapter } from './impl/stub';
import {
  arbAgentCapabilities,
  arbAgentInput,
  arbAgentOutput,
  arbPlatformId,
} from './arbitraries';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a `StubAdapter` instance whose script emits the supplied
 * sequence of outputs. Each adapter is given a unique platform id so
 * adapters can be registered in the same registry without clashing.
 */
function makeStub(
  platform: string,
  outputs: readonly AgentOutput[],
  capabilitiesOverride?: Partial<AgentCapabilities>,
): AgentAdapter {
  return createStubAdapter({
    capabilities: {
      platform,
      supportsStreaming: true,
      supportsTools: true,
      supportsSkills: true,
      models: ['stub-1'],
      ...capabilitiesOverride,
    },
    script: () => outputs,
  });
}

/** Fully drain an adapter's response stream into an array. */
async function drainResponses(adapter: AgentAdapter): Promise<AgentOutput[]> {
  const collected: AgentOutput[] = [];
  for await (const out of adapter.receiveResponse()) {
    collected.push(out);
  }
  return collected;
}

// ---------------------------------------------------------------------------
// Property 15 — Adapter interface contract
// ---------------------------------------------------------------------------

describe('adapter registry — interface contract', () => {
  // **Feature: agent-swarm-framework, Property 15: Adapter interface contract**
  // Validates: Requirements 5.1, 5.2
  test('every registered adapter exposes the AgentAdapter surface and a non-empty platform', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(arbPlatformId, { minLength: 1, maxLength: 4 }),
        (platforms) => {
          const registry = createAdapterRegistry();
          for (const p of platforms) {
            registry.register(makeStub(p, []));
          }

          for (const p of platforms) {
            const adapter = registry.get(p);
            // 5.1 — interface members exist with correct types.
            expect(adapter).toBeDefined();
            expect(isAgentAdapter(adapter)).toBe(true);
            const a = adapter as AgentAdapter;
            expect(typeof a.platform).toBe('string');
            expect(a.platform.length).toBeGreaterThan(0);
            expect(typeof a.sendMessage).toBe('function');
            expect(typeof a.receiveResponse).toBe('function');
            expect(typeof a.getCapabilities).toBe('function');
            // 5.2 — calling getCapabilities returns a valid descriptor.
            const caps = a.getCapabilities();
            expect(typeof caps.platform).toBe('string');
            expect(caps.platform.length).toBeGreaterThan(0);
          }

          // `list()` mirrors the same set.
          const listed = registry.list().map((d) => d.platform);
          for (const p of platforms) {
            expect(listed).toContain(p);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 16 — Adapter responses conform to the unified shape
// ---------------------------------------------------------------------------

describe('adapter responses — unified output schema', () => {
  // **Feature: agent-swarm-framework, Property 16: Adapter responses conform to a platform-independent shape**
  // Validates: Requirements 5.3
  test('every yielded value matches the AgentOutput discriminated union', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbPlatformId,
        fc.array(arbAgentOutput, { minLength: 0, maxLength: 8 }),
        arbAgentInput,
        async (platform, scriptedOutputs, input) => {
          const adapter = makeStub(platform, scriptedOutputs);
          await adapter.sendMessage(input as AgentInput);
          const observed = await drainResponses(adapter);

          // 5.3 — every observed event passes the structural type guard.
          for (const out of observed) {
            expect(isAgentOutput(out)).toBe(true);
          }
          // The stub round-trips the script verbatim.
          expect(observed).toEqual(scriptedOutputs);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 17 — Adapter errors are normalized
// ---------------------------------------------------------------------------

describe('adapter errors — normalization', () => {
  // **Feature: agent-swarm-framework, Property 17: Adapter errors are normalized**
  // Validates: Requirements 5.4
  test('any error thrown by the adapter implementation surfaces as AdapterError with cause', async () => {
    const arbCause = fc.oneof(
      fc.string().map((s) => new Error(s)),
      fc.string(),
      fc.integer(),
      fc.constant(null),
      fc.record({ message: fc.string() }),
    );

    await fc.assert(
      fc.asyncProperty(
        arbPlatformId,
        arbCause,
        arbAgentInput,
        async (platform, cause, input) => {
          const adapter = createStubAdapter({
            capabilities: {
              platform,
              supportsStreaming: false,
              supportsTools: false,
              supportsSkills: false,
              models: [],
            },
            // Throw the raw value so we can verify the framework normalizes
            // *whatever* the adapter raised, not just `Error` instances.
            script: () => {
              throw cause;
            },
          });

          let thrown: unknown;
          try {
            await adapter.sendMessage(input as AgentInput);
          } catch (err) {
            thrown = err;
          }

          // 5.4 — error is normalized to AdapterError with the original cause.
          expect(thrown).toBeInstanceOf(AdapterError);
          const adapterErr = thrown as AdapterError;
          expect(adapterErr.cause).toBe(cause);
          expect(adapterErr.platform).toBe(platform);

          // The response stream must surface the same normalized error.
          let streamThrown: unknown;
          try {
            const it = adapter.receiveResponse()[Symbol.asyncIterator]();
            await it.next();
          } catch (err) {
            streamThrown = err;
          }
          expect(streamThrown).toBeInstanceOf(AdapterError);
          expect((streamThrown as AdapterError).cause).toBe(cause);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 36 — New adapter files auto-register
// ---------------------------------------------------------------------------

describe('adapter registry — auto-registration', () => {
  // **Feature: agent-swarm-framework, Property 36: New adapter files auto-register**
  // Validates: Requirements 11.4
  test('every default-exported factory in the module map appears in registry.list()', () => {
    fc.assert(
      fc.property(
        // A non-empty set of distinct platforms — each will be turned
        // into a synthetic module file with a default-export factory.
        fc.uniqueArray(arbPlatformId, { minLength: 1, maxLength: 6 }),
        // Some non-factory junk modules that must be silently skipped.
        fc.array(
          fc.oneof(
            fc.constant({ default: 42 }),
            fc.constant({ default: 'not a function' }),
            fc.constant({}),
            fc.constant({ default: null }),
          ),
          { maxLength: 4 },
        ),
        (platforms, junk) => {
          const modules: Record<string, AdapterModule> = {};
          for (const p of platforms) {
            const factory: AgentAdapterFactory = () => makeStub(p, []);
            modules[`./impl/${p}.ts`] = { default: factory };
          }
          junk.forEach((m, i) => {
            modules[`./impl/_junk-${i}.ts`] = m as AdapterModule;
          });

          const registry = createAdapterRegistry();
          loadAdaptersFromModules(registry, modules);

          const listed = new Set(registry.list().map((d) => d.platform));
          // 11.4 — every produced platform is exposed by `list()`.
          for (const p of platforms) {
            expect(listed.has(p)).toBe(true);
          }
          // Junk modules did not pollute the registry.
          expect(registry.size()).toBe(platforms.length);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Smoke check: each shipped impl/* registers under its declared platform.
// This isn't one of the numbered properties — it's a non-PBT guard that
// the static set of in-tree adapters wires up cleanly.
// ---------------------------------------------------------------------------

describe('adapter registry — bundled implementations', () => {
  test('every file under impl/ that default-exports a factory registers itself', () => {
    // Mirror the real auto-register surface but with `eager: true`
    // already realized by Vitest's bundler.
    const modules = import.meta.glob('./impl/*.ts', { eager: true }) as Record<
      string,
      AdapterModule
    >;
    const registry = createAdapterRegistry();
    loadAdaptersFromModules(registry, modules);

    const platforms = registry.list().map((d) => d.platform);
    // Each shipped real-platform adapter is present.
    expect(platforms).toContain('stub');
    expect(platforms).toContain('claude-code');
    expect(platforms).toContain('codex');
    expect(platforms).toContain('openclaw');
    expect(platforms).toContain('hermes');
  });
});

// Reference unused imports so editors don't strip them; keeps the
// test file fully self-contained for readers.
void (arbAgentCapabilities as unknown);
