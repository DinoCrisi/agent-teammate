/**
 * Skill folder ↔ {@link SerializedSkill} codec.
 *
 * The {@link SkillManifest} type intentionally tracks only the *list*
 * of bundled file paths (so `load` stays cheap — see Requirement 9.5);
 * the codec therefore preserves that list, with optional file contents
 * passed in alongside via {@link SerializeOptions} when callers need a
 * fully-populated payload (e.g. Bridge transfer in Task 13).
 *
 * Round-trip guarantee (Requirement 9.6 / Property 30):
 *
 *   for any valid SkillManifest `sk`:
 *     deserialize(serialize(sk)) is structurally equal to `sk`
 *     and serialize(sk)['SKILL.md'] re-parses into sk.frontmatter / sk.body
 *
 * Validates: Requirements 9.6
 */

import type { SerializedSkill, SkillId, SkillManifest } from '../shared/types';
import { SkillLoadError } from './errors';
import { parseSkillMarkdown, printSkillMarkdown } from './frontmatter';

const SKILL_MD_FILENAME = 'SKILL.md';

export interface SerializeOptions {
  /**
   * Optional map from bundled-file relative path to file content. Only
   * paths listed in `manifest.bundledFiles` are honoured; unknown
   * entries throw.
   */
  readonly bundledFileContents?: Readonly<Record<string, string>>;
  /**
   * Placeholder content used for any bundled file path that does not
   * have an entry in {@link bundledFileContents}. Defaults to the
   * empty string so callers that only care about the structural
   * round-trip do not need to invent content.
   */
  readonly placeholder?: string;
}

export interface DeserializeOptions {
  /** Skill id assigned to the resulting manifest. */
  readonly id: SkillId;
  /**
   * Folder path embedded in the resulting manifest. Codec consumers
   * that don't care can pass an empty string; the engine sets a real
   * path when it materializes the manifest on disk.
   */
  readonly folderPath?: string;
}

/**
 * Render a {@link SkillManifest} into a flat {@link SerializedSkill}
 * payload. Always emits a `SKILL.md` key; emits one additional key per
 * bundled file path. Bundled-file values come from
 * `options.bundledFileContents` when provided, falling back to
 * `options.placeholder` (default: empty string).
 */
export function serialize(
  manifest: SkillManifest,
  options: SerializeOptions = {},
): SerializedSkill {
  const skillMd = printSkillMarkdown(manifest.frontmatter, manifest.body);
  const placeholder = options.placeholder ?? '';
  const out: Record<string, string> = { [SKILL_MD_FILENAME]: skillMd };

  // Validate that any explicit content key matches a real bundled file.
  if (options.bundledFileContents !== undefined) {
    const allowed = new Set(manifest.bundledFiles);
    for (const key of Object.keys(options.bundledFileContents)) {
      if (key === SKILL_MD_FILENAME) {
        throw new SkillLoadError(
          'SKILL.md is not a bundled file',
          manifest.folderPath,
        );
      }
      if (!allowed.has(key)) {
        throw new SkillLoadError(
          `bundled file content provided for unknown path: ${key}`,
          manifest.folderPath,
        );
      }
    }
  }

  for (const relPath of manifest.bundledFiles) {
    if (relPath === SKILL_MD_FILENAME) {
      throw new SkillLoadError(
        'SKILL.md must not appear in bundledFiles',
        manifest.folderPath,
      );
    }
    out[relPath] = options.bundledFileContents?.[relPath] ?? placeholder;
  }
  return out;
}

/**
 * Parse a {@link SerializedSkill} payload back into a
 * {@link SkillManifest}. The `SKILL.md` key is required; any other key
 * becomes an entry of `bundledFiles` (sorted lexicographically so the
 * result is deterministic).
 *
 * Throws {@link SkillLoadError} when the payload is missing
 * `SKILL.md`, when its frontmatter is malformed, or when it lacks the
 * required `name` / `description` fields.
 */
export function deserialize(
  serialized: SerializedSkill,
  options: DeserializeOptions,
): SkillManifest {
  const sourcePath = options.folderPath ?? '';
  const skillMd = serialized[SKILL_MD_FILENAME];
  if (typeof skillMd !== 'string') {
    throw new SkillLoadError(
      'serialized skill payload is missing SKILL.md',
      sourcePath,
    );
  }
  const { frontmatter, body } = parseSkillMarkdown(skillMd, sourcePath);
  const bundledFiles = Object.keys(serialized)
    .filter((k) => k !== SKILL_MD_FILENAME)
    .slice()
    .sort();
  return {
    id: options.id,
    folderPath: sourcePath,
    frontmatter,
    body,
    bundledFiles,
  };
}
