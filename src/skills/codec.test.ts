/**
 * Property test for the skill folder ↔ {@link SerializedSkill} codec.
 *
 * Property 30: Skill folder serialization round-trip.
 * Validates: Requirements 9.6
 */

import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { deserialize, serialize } from './codec';
import { parseSkillMarkdown } from './frontmatter';
import { arbSkillManifest } from './arbitraries';

describe('skills — codec round-trip', () => {
  // **Feature: agent-swarm-framework, Property 30: Skill folder serialization round-trip**
  // Validates: Requirements 9.6
  test('deserialize(serialize(sk)) ≅ sk and SKILL.md re-parses identically', () => {
    fc.assert(
      fc.property(arbSkillManifest, (manifest) => {
        // The codec emits one key per bundledFile; supply matching content
        // so the round-trip preserves the bundled-file list verbatim.
        const bundledFileContents = Object.fromEntries(
          manifest.bundledFiles.map((rel) => [rel, `content-${rel}`]),
        );
        const serialized = serialize(manifest, { bundledFileContents });
        const restored = deserialize(serialized, {
          id: manifest.id,
          folderPath: manifest.folderPath,
        });

        // Structural equality (ignoring property order — matches `toEqual`).
        expect(restored.id).toBe(manifest.id);
        expect(restored.folderPath).toBe(manifest.folderPath);
        expect(restored.frontmatter).toEqual(manifest.frontmatter);
        expect(restored.body).toBe(manifest.body);
        expect(restored.bundledFiles).toEqual(manifest.bundledFiles.slice().sort());

        // The serialized SKILL.md re-parses into the same frontmatter + body.
        const skillMd = serialized['SKILL.md'];
        expect(typeof skillMd).toBe('string');
        const reparsed = parseSkillMarkdown(skillMd as string, manifest.folderPath);
        expect(reparsed.frontmatter).toEqual(manifest.frontmatter);
        expect(reparsed.body).toBe(manifest.body);
      }),
      { numRuns: 500 },
    );
  });
});
