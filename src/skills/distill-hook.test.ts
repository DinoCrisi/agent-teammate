/**
 * Property tests for the orchestration → skill-distillation hook.
 *
 * Property 25: Delivery triggers exactly one distillation.
 * Validates: Requirements 9.1
 *
 * Property 26: Distilled skills produce a valid SKILL.md.
 * Validates: Requirements 9.2
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { createMessageBus } from '../message-bus';
import type { Artifact, SwarmMessage, SwarmSession } from '../shared/types';
import { subscribeDistillOnDelivery } from './distill-hook';
import { MemorySkillFs } from './memory-fs';
import { parseSkillMarkdown } from './frontmatter';
import { arbBareScalar } from './arbitraries';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const arbSessionId = fc
  .string({ minLength: 1, maxLength: 12 })
  .map((s) => s.replace(/[^A-Za-z0-9_\-]/g, 'a'))
  .filter((s) => s.length > 0);

const arbArtifact: fc.Arbitrary<Artifact> = fc.record({
  content: fc.oneof(fc.string(), fc.constant(null)),
  log: fc.string({ maxLength: 24 }),
  tokensUsed: fc.integer({ min: 0, max: 1_000 }),
});

function makeDeliveredSession(
  id: string,
  request: string,
  taskCount: number,
  artifact: Artifact,
): SwarmSession {
  const tasks = Array.from({ length: taskCount }, (_, i) => ({
    id: `${id}-t${i}`,
    goal: `goal-${i}`,
    input: null,
    suggestedAgent: '@worker',
    status: 'approved' as const,
    artifact,
  }));
  return {
    id,
    userRequest: request,
    status: 'delivered',
    tasks,
    createdAt: 1,
    delivery: {
      sessionId: id,
      summary: `summary for ${id}`,
      artifacts: tasks.map(() => artifact),
      deliveredAt: 2,
    },
  };
}

function publishDelivery(bus: ReturnType<typeof createMessageBus>, sessionId: string): void {
  const msg: SwarmMessage = {
    sender: '@system',
    receiver: '@coordinator',
    sessionId,
    kind: 'status',
    payload: { event: 'session_delivered', sessionId },
    timestamp: 3,
  };
  bus.publish(msg);
}

async function flushMicrotasks(): Promise<void> {
  // The hook processes status messages synchronously but kicks off
  // `distill` via `void runDistill(...)`, which schedules the actual
  // FS work as microtasks. Awaiting an explicit Promise.resolve chain
  // a few times drains them all.
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

// ===========================================================================
// 10.6 — Property 25: Delivery triggers exactly one distillation
// ===========================================================================

describe('skills — distillation hook (delivery triggers exactly one distill)', () => {
  // **Feature: agent-swarm-framework, Property 25: Delivery triggers exactly one distillation**
  // Validates: Requirements 9.1
  test('one delivery → exactly one distill, even with duplicate events', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbSessionId,
        arbBareScalar,
        fc.integer({ min: 1, max: 4 }),
        arbArtifact,
        fc.integer({ min: 1, max: 5 }),
        async (sessionId, request, taskCount, artifact, repeats) => {
          const fs = new MemorySkillFs();
          const bus = createMessageBus({ now: () => 0 });
          const session = makeDeliveredSession(sessionId, request, taskCount, artifact);

          let distillCount = 0;
          const unsubscribe = subscribeDistillOnDelivery({
            bus,
            fs,
            targetRootDir: '/skills',
            getSession: (id) => (id === session.id ? session : undefined),
            onDistilled: () => {
              distillCount += 1;
            },
          });

          // Publish the delivery event multiple times — the hook must
          // de-duplicate so distillation runs exactly once.
          for (let i = 0; i < repeats; i += 1) {
            publishDelivery(bus, sessionId);
          }
          await flushMicrotasks();

          expect(distillCount).toBe(1);

          // The skill folder should exist with a SKILL.md.
          const folder = `/skills/session-${sessionId}/SKILL.md`;
          expect(await fs.fileExists(folder)).toBe(true);

          unsubscribe();
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ===========================================================================
// 10.7 — Property 26: Distilled skills produce a valid SKILL.md
// ===========================================================================

describe('skills — distillation produces a valid SKILL.md', () => {
  // **Feature: agent-swarm-framework, Property 26: Distilled skills produce a valid SKILL.md**
  // Validates: Requirements 9.2
  test('every distilled SKILL.md re-parses with non-empty name + description', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbSessionId,
        arbBareScalar,
        fc.integer({ min: 0, max: 4 }),
        arbArtifact,
        async (sessionId, request, taskCount, artifact) => {
          const fs = new MemorySkillFs();
          const bus = createMessageBus({ now: () => 0 });
          const session = makeDeliveredSession(sessionId, request, taskCount, artifact);

          let distilledPath: string | undefined;
          const unsubscribe = subscribeDistillOnDelivery({
            bus,
            fs,
            targetRootDir: '/skills',
            getSession: (id) => (id === session.id ? session : undefined),
            onDistilled: (m) => {
              distilledPath = `${m.folderPath}/SKILL.md`;
            },
          });

          publishDelivery(bus, sessionId);
          await flushMicrotasks();

          expect(distilledPath).toBeDefined();
          const contents = await fs.readTextFile(distilledPath as string);
          // Must have a frontmatter block.
          expect(contents.startsWith('---\n')).toBe(true);
          // Re-parsing succeeds and name/description are non-empty.
          const { frontmatter } = parseSkillMarkdown(contents, distilledPath as string);
          expect(typeof frontmatter.name).toBe('string');
          expect((frontmatter.name as string).length).toBeGreaterThan(0);
          expect(typeof frontmatter.description).toBe('string');
          expect((frontmatter.description as string).length).toBeGreaterThan(0);

          unsubscribe();
        },
      ),
      { numRuns: 100 },
    );
  });
});
