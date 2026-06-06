/**
 * Property 35 — Module dependency graph respects the message-bus rule.
 *
 * For any pair of modules `(A, B)` drawn from
 *   { orchestration, visualization, configuration, adapters, skills }
 * with `A != B`, the static dependency graph contains no direct
 * import edge from `A` to `B`. The only allowed inter-module hub is
 * `message-bus`, so peers must communicate through it.
 *
 * Validates: Requirements 11.3
 *
 * Implementation note:
 *   We invoke dependency-cruiser's JS API once (in `beforeAll`),
 *   normalize the resulting module list into a set of
 *   `from-peer -> to-peer` edges, and then have fast-check pick
 *   ordered pairs from the peer set to assert the edge set is empty.
 *   Cruising is expensive, so it must not run inside the property
 *   body — but the property itself still enumerates every pair
 *   uniformly across iterations, including shrinking.
 */

import { beforeAll, describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { cruise, type ICruiseResult, type IModule } from 'dependency-cruiser';
import path from 'node:path';

/** The five non-bus peer modules subject to the no-direct-edge rule. */
const PEER_MODULES = [
  'orchestration',
  'visualization',
  'configuration',
  'adapters',
  'skills',
] as const;
type PeerModule = (typeof PEER_MODULES)[number];

/** Match `src/<peer>/...` (POSIX or Windows separator). */
function peerOfPath(p: string): PeerModule | null {
  // dependency-cruiser emits forward-slash paths even on Windows, but
  // be defensive in case the underlying resolver leaks back-slashes.
  const normalized = p.replace(/\\/g, '/');
  const m = /^src\/([^/]+)\//.exec(normalized);
  if (!m) return null;
  const seg = m[1];
  if (seg === undefined) return null;
  return (PEER_MODULES as readonly string[]).includes(seg)
    ? (seg as PeerModule)
    : null;
}

interface DirectEdge {
  from: PeerModule;
  to: PeerModule;
  fromFile: string;
  toFile: string;
}

const edges: DirectEdge[] = [];
let modulesScanned = 0;

beforeAll(async () => {
  const result = await cruise(
    ['src'],
    {
      // We only need the dependency graph; skip rule evaluation entirely
      // so we don't pay for the rule engine and don't care whether
      // the shipped config has been adjusted.
      validate: false,
      doNotFollow: { path: 'node_modules' },
      tsPreCompilationDeps: true,
      tsConfig: {
        fileName: path.resolve(__dirname, '..', 'tsconfig.json'),
      },
      // Skip test files — they're allowed to wire across modules
      // (they exercise multiple modules together by design).
      exclude: { path: '\\.test\\.tsx?$|\\.spec\\.tsx?$' },
    },
    {
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  );

  // With `validate: false` and no explicit reporter, the JS API
  // returns the structured `ICruiseResult` on `output`.
  const cruiseResult = result.output as ICruiseResult;
  const modules: IModule[] = cruiseResult.modules ?? [];
  modulesScanned = modules.length;

  for (const mod of modules) {
    const fromPeer = peerOfPath(mod.source);
    if (!fromPeer) continue;
    for (const dep of mod.dependencies) {
      const toPeer = peerOfPath(dep.resolved);
      if (!toPeer || toPeer === fromPeer) continue;
      edges.push({
        from: fromPeer,
        to: toPeer,
        fromFile: mod.source,
        toFile: dep.resolved,
      });
    }
  }
});

describe('module dependency graph — message-bus rule', () => {
  // Sanity guard: the cruise actually saw the codebase. Without this,
  // a misconfigured run could vacuously satisfy the property.
  test('cruise discovered the source tree', () => {
    expect(modulesScanned).toBeGreaterThan(10);
  });

  // **Feature: agent-swarm-framework, Property 35: Module dependency graph respects the message-bus rule**
  // Validates: Requirements 11.3
  test('no direct import edge exists between any two distinct peer modules', () => {
    // Index edges by (from -> to) so every fast-check iteration is O(1).
    const edgeIndex = new Map<string, DirectEdge[]>();
    for (const e of edges) {
      const key = `${e.from}->${e.to}`;
      const bucket = edgeIndex.get(key);
      if (bucket) bucket.push(e);
      else edgeIndex.set(key, [e]);
    }

    const arbPeer = fc.constantFrom(...PEER_MODULES);
    fc.assert(
      fc.property(arbPeer, arbPeer, (from, to) => {
        // The property only constrains *distinct* pairs.
        fc.pre(from !== to);
        const offending = edgeIndex.get(`${from}->${to}`);
        if (offending && offending.length > 0) {
          // Surface the actual offending edge so failures are
          // immediately diagnosable instead of opaque.
          throw new Error(
            `Forbidden direct import: ${from} -> ${to}\n` +
              offending
                .map((e) => `  ${e.fromFile}  →  ${e.toFile}`)
                .join('\n'),
          );
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });
});
