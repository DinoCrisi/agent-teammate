/**
 * Wire session_delivered → distill → Skill Store catalog refresh.
 *
 * Uses the real filesystem (NodeSkillFs) in production so distilled
 * skills survive restarts. Falls back to MemorySkillFs in environments
 * without Node.js fs access.
 */

import type { MessageBus } from '../../message-bus';
import type { SkillFsPort } from '../../skills/fs-port';
import { subscribeDistillOnDelivery } from '../../skills/distill-hook';
import { MemorySkillFs } from '../../skills/memory-fs';
import type { SessionId, SwarmSession } from '../../shared/types';
import { upsertDistilledSkill } from './skill-store';

export interface SkillDistillSyncOptions {
  readonly bus: MessageBus;
  readonly getSession: (id: SessionId) => SwarmSession | undefined;
}

const TARGET_ROOT = 'distilled';

let cachedNodeFsPromise: Promise<SkillFsPort> | null = null;

function loadNodeSkillFs(): Promise<SkillFsPort> {
  if (cachedNodeFsPromise !== null) return cachedNodeFsPromise;
  cachedNodeFsPromise = (async () => {
    try {
      const { createNodeSkillFs } = await import('../../skills/node-fs');
      return createNodeSkillFs({ rootDir: undefined });
    } catch {
      return new MemorySkillFs();
    }
  })();
  return cachedNodeFsPromise;
}

export function startSkillDistillSync(options: SkillDistillSyncOptions): () => void {
  const fsPromise = loadNodeSkillFs();
  const memFs = new MemorySkillFs();

  // Start with the in-memory FS immediately so we don't block the event loop.
  // Swap in the real FS once it's loaded.
  const dispose = subscribeDistillOnDelivery({
    bus: options.bus,
    fs: memFs,
    targetRootDir: TARGET_ROOT,
    getSession: options.getSession,
    onDistilled: (manifest) => {
      upsertDistilledSkill({
        id: manifest.id,
        name: manifest.frontmatter.name,
        description: manifest.frontmatter.description,
        body: manifest.body,
      });
      // Also persist to real filesystem if available.
      void fsPromise.then((fs) => {
        const skillDir = fs.join(TARGET_ROOT, manifest.id);
        void fs.writeTextFile(fs.join(skillDir, 'SKILL.md'), manifest.body).catch(() => {});
      });
    },
    onError: (err, sessionId) => {
      console.warn('[skill-distill] failed for session', sessionId, err);
    },
  });

  // Swap the real FS in once loaded.
  void fsPromise.then((realFs) => {
    dispose();
    startSkillDistillSyncReal(options, realFs);
  });

  return dispose;
}

function startSkillDistillSyncReal(
  options: SkillDistillSyncOptions,
  fs: SkillFsPort,
): void {
  subscribeDistillOnDelivery({
    bus: options.bus,
    fs,
    targetRootDir: TARGET_ROOT,
    getSession: options.getSession,
    onDistilled: (manifest) => {
      upsertDistilledSkill({
        id: manifest.id,
        name: manifest.frontmatter.name,
        description: manifest.frontmatter.description,
        body: manifest.body,
      });
    },
    onError: (err, sessionId) => {
      console.warn('[skill-distill] failed for session', sessionId, err);
    },
  });
}
