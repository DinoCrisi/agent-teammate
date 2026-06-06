/**
 * Property test for malformed skill rejection.
 *
 * Property 31: Malformed skills are rejected.
 * Validates: Requirements 9.7
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { SkillLoadError } from './errors';
import { readSkillIndexEntry } from './loader';
import { MemorySkillFs } from './memory-fs';
import { printSkillMarkdown } from './frontmatter';
import { arbSkillId, arbBareScalar } from './arbitraries';
import type { SkillId } from '../shared/types';

// Variants of malformed SKILL.md content.
const arbMalformed = fc.oneof(
  // Missing frontmatter altogether.
  fc.constant({ kind: 'no-frontmatter', content: '# just a body' }),
  // Frontmatter with neither `name` nor `description`.
  fc.constant({ kind: 'empty-fm', content: '---\nfoo: bar\n---\nbody' }),
  // Frontmatter missing only `name`.
  arbBareScalar.map((d) => ({
    kind: 'no-name',
    content: `---\ndescription: ${d}\n---\nbody`,
  })),
  // Frontmatter missing only `description`.
  arbBareScalar.map((n) => ({
    kind: 'no-description',
    content: `---\nname: ${n}\n---\nbody`,
  })),
  // Frontmatter with empty `name`.
  arbBareScalar.map((d) => ({
    kind: 'empty-name',
    content: `---\nname: ""\ndescription: ${d}\n---\nbody`,
  })),
  // Frontmatter with empty `description`.
  arbBareScalar.map((n) => ({
    kind: 'empty-description',
    content: `---\nname: ${n}\ndescription: ""\n---\nbody`,
  })),
  // Folder missing SKILL.md entirely (signal via sentinel).
  fc.constant({ kind: 'no-skill-md', content: null }),
);

describe('skills — malformed skills are rejected', () => {
  // **Feature: agent-swarm-framework, Property 31: Malformed skills are rejected**
  // Validates: Requirements 9.7
  test('readSkillIndexEntry throws SkillLoadError carrying the offending path', async () => {
    await fc.assert(
      fc.asyncProperty(arbSkillId, arbMalformed, async (id, sample) => {
        const fs = new MemorySkillFs();
        const folderPath = `/skills/${id}`;
        if (sample.content !== null) {
          fs.setFile(`${folderPath}/SKILL.md`, sample.content);
        } else {
          // Place a sibling file so the folder is non-empty but lacks SKILL.md.
          fs.setFile(`${folderPath}/other.md`, 'unrelated');
        }

        let threw: unknown;
        try {
          await readSkillIndexEntry({ folderPath, id: id as SkillId, fs });
        } catch (err) {
          threw = err;
        }

        expect(threw).toBeInstanceOf(SkillLoadError);
        const e = threw as SkillLoadError;
        // Path must be present and non-empty so the user can locate the issue.
        expect(typeof e.path).toBe('string');
        expect(e.path.length).toBeGreaterThan(0);
        // Path must reference the offending folder or its SKILL.md.
        expect(e.path.startsWith(folderPath)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  test('a well-formed folder is accepted (sanity)', async () => {
    const fs = new MemorySkillFs();
    const folderPath = '/skills/ok';
    fs.setFile(
      `${folderPath}/SKILL.md`,
      printSkillMarkdown({ name: 'ok', description: 'fine' }, 'body'),
    );
    const entry = await readSkillIndexEntry({
      folderPath,
      id: 'ok' as SkillId,
      fs,
    });
    expect(entry).toEqual({ id: 'ok', name: 'ok', description: 'fine' });
  });
});
