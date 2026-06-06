/**
 * fast-check arbitraries for the `skills` module property tests.
 *
 * These generators target the round-trip and rejection properties
 * (Properties 26, 30, 31). They are deliberately constrained so the
 * scalars they produce stay within the YAML subset the framework's
 * frontmatter parser supports (see `frontmatter.ts`):
 *
 *   - frontmatter values are strings or string lists
 *   - keys are simple identifiers
 *   - body is arbitrary text (round-tripped verbatim)
 */

import fc from 'fast-check';
import type {
  SkillFrontmatter,
  SkillId,
  SkillManifest,
} from '../shared/types';

/** Identifier-style key — keeps frontmatter parser-friendly. */
export const arbFrontmatterKey: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 12 })
  .map((s) => s.replace(/[^A-Za-z0-9_]/g, '_'))
  .filter((s) => s.length > 0 && /^[A-Za-z_]/.test(s) && !['name', 'description'].includes(s));

/** Bare scalar value — printable, no newlines or YAML-flow characters. */
export const arbBareScalar: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 24 })
  .map((s) => s.replace(/[\r\n\t"'\\:#@%&*!|>?,\[\]]/g, ' ').trim())
  .filter((s) => s.length > 0 && !/^[-?#@%&*!|>'"\[]/u.test(s));

/** A scalar that may contain Unicode, newlines, special characters. */
export const arbRichScalar: fc.Arbitrary<string> = fc
  .oneof(
    fc.string({ minLength: 1, maxLength: 24 }),
    fc.fullUnicodeString({ minLength: 1, maxLength: 24 }),
    fc
      .array(fc.string({ minLength: 0, maxLength: 12 }), {
        minLength: 1,
        maxLength: 4,
      })
      .map((parts) => parts.join('\n')),
  )
  .filter((s) => s.length > 0);

/** Required `name` — forced non-empty after trimming. */
export const arbSkillName: fc.Arbitrary<string> = arbBareScalar;

export const arbSkillDescription: fc.Arbitrary<string> = fc.oneof(
  arbBareScalar,
  fc.string({ minLength: 1, maxLength: 64 }).map((s) => s.replace(/[\r\n\t"'\\:#@%&*!|>?,\[\]]/g, ' ').trim()).filter((s) => s.length > 0),
);

/** Frontmatter arbitrary — always emits required keys + occasional extras. */
export const arbSkillFrontmatter: fc.Arbitrary<SkillFrontmatter> = fc
  .record({
    name: arbSkillName,
    description: arbSkillDescription,
    extras: fc.array(
      fc.tuple(
        arbFrontmatterKey,
        fc.oneof(arbRichScalar, fc.array(arbBareScalar, { maxLength: 4 })),
      ),
      { maxLength: 3 },
    ),
  })
  .map(({ name, description, extras }) => {
    const fm: SkillFrontmatter = { name, description };
    const seen = new Set<string>();
    for (const [k, v] of extras) {
      if (seen.has(k)) continue;
      seen.add(k);
      fm[k] = v;
    }
    return fm;
  });

/** Skill manifest body — arbitrary text, preserved verbatim. */
export const arbSkillBody: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  fc.string({ maxLength: 64 }),
  fc.fullUnicodeString({ maxLength: 64 }),
);

/** Bundled file relative path: `<segment>(/<segment>){0,2}`. */
export const arbBundledRelPath: fc.Arbitrary<string> = fc
  .array(
    fc
      .string({ minLength: 1, maxLength: 8 })
      .map((s) => s.replace(/[^A-Za-z0-9_\-]/g, '_'))
      .filter((s) => s.length > 0 && s !== '.' && s !== '..'),
    { minLength: 1, maxLength: 3 },
  )
  .map((parts) => parts.join('/'))
  .filter((p) => p !== 'SKILL.md');

/** SkillId arbitrary — folder-name-safe, deduplicated. */
export const arbSkillId: fc.Arbitrary<SkillId> = fc
  .string({ minLength: 1, maxLength: 16 })
  .map((s) => s.replace(/[^A-Za-z0-9_\-]/g, '_'))
  .filter((s) => s.length > 0);

export const arbSkillManifest: fc.Arbitrary<SkillManifest> = fc
  .record({
    id: arbSkillId,
    folderPath: fc
      .string({ minLength: 1, maxLength: 16 })
      .map((s) => `/skills/${s.replace(/[^A-Za-z0-9_\-]/g, '_') || 'sk'}`),
    frontmatter: arbSkillFrontmatter,
    body: arbSkillBody,
    bundledFiles: fc
      .uniqueArray(arbBundledRelPath, { maxLength: 4, selector: (p) => p })
      .map((arr) => arr.slice().sort()),
  });
