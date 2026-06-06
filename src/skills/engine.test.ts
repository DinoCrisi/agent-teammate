/**
 * Property tests for the skill engine — progressive disclosure of
 * bundled files (Property 29).
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { createSkillEngine } from './engine';
import { MemorySkillFs } from './memory-fs';
import { printSkillMarkdown } from './frontmatter';
import {
  arbSkillFrontmatter,
  arbSkillId,
  arbSkillBody,
  arbBundledRelPath,
} from './arbitraries';
import type { SkillId } from '../shared/types';

// ===========================================================================
// 10.8 — Property 29: Bundled files are only read when referenced
// ===========================================================================

describe('skills — bundled files are only read when referenced', () => {
  // **Feature: agent-swarm-framework, Property 29: Bundled files are only read when referenced**
  // Validates: Requirements 9.5
  test('load() reads SKILL.md only; readBundledFile() reads exactly the requested file', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbSkillId,
        arbSkillFrontmatter,
        arbSkillBody,
        fc.uniqueArray(arbBundledRelPath, { minLength: 1, maxLength: 4, selector: (p) => p }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 4 }),
        async (id, frontmatter, body, bundled, accessMask) => {
          const fs = new MemorySkillFs();
          const rootDir = '/skills';
          const folderPath = fs.join(rootDir, id);

          // Seed the skill folder.
          fs.setFile(fs.join(folderPath, 'SKILL.md'), printSkillMarkdown(frontmatter, body));
          for (const rel of bundled) {
            fs.setFile(fs.join(folderPath, rel), `body-${rel}`);
          }

          // Track every bundled-file read via the engine observer.
          const readSequence: { id: SkillId; relPath: string }[] = [];
          const engine = createSkillEngine({
            rootDir,
            fs,
            onBundledFileRead: (sid, rel) => readSequence.push({ id: sid, relPath: rel }),
          });

          // Build the index — must not trigger any bundled-file reads.
          await engine.buildIndex();
          expect(readSequence).toEqual([]);

          // Load the manifest — still no bundled reads.
          const manifest = await engine.load(id);
          expect(readSequence).toEqual([]);

          expect(manifest.bundledFiles).toEqual(bundled.slice().sort());

          // Now request a subset of bundled files. Only those reads
          // should appear, in the order requested.
          const expected: string[] = [];
          for (let i = 0; i < bundled.length; i += 1) {
            const flag = accessMask[i % accessMask.length];
            if (!flag) continue;
            const rel = bundled[i] as string;
            expected.push(rel);
            const content = await engine.readBundledFile(id, rel);
            expect(content).toBe(`body-${rel}`);
          }

          expect(readSequence.map((r) => r.relPath)).toEqual(expected);
          for (const r of readSequence) expect(r.id).toBe(id);
        },
      ),
      { numRuns: 100 },
    );
  });
});
