/**
 * SKILL.md scanner and skill index builder.
 *
 * Walks the configured root directory, opens every immediate child as a
 * candidate skill folder, parses just the YAML frontmatter of its
 * `SKILL.md`, and emits a list of {@link SkillIndexEntry} values so the
 * coordinator can perform progressive disclosure (Requirement 9.3).
 *
 * Skill ids are derived from the folder name. The folder name MUST be a
 * stable, file-system-safe identifier; the loader does not silently
 * normalize it.
 *
 * Validates: Requirements 9.3, 9.7
 */

import type { SkillId, SkillIndexEntry } from '../shared/types';
import { SkillLoadError } from './errors';
import type { SkillFsPort } from './fs-port';
import { parseSkillMarkdown } from './frontmatter';

export interface BuildSkillIndexOptions {
  /** Root directory containing one folder per skill. */
  readonly rootDir: string;
  /** Filesystem implementation. */
  readonly fs: SkillFsPort;
}

/**
 * Scan `rootDir` for skill folders and return one {@link SkillIndexEntry}
 * per folder that contains a valid `SKILL.md`.
 *
 * Behaviour:
 *   - if `rootDir` does not exist, returns `[]`
 *   - skill folders without a `SKILL.md` raise {@link SkillLoadError}
 *   - skill folders whose `SKILL.md` lacks `name` / `description` raise
 *     {@link SkillLoadError}
 *
 * The ordering of the returned list is the lexicographic ordering of
 * folder names — deterministic so property tests can reason about it.
 */
export async function buildSkillIndex(
  options: BuildSkillIndexOptions,
): Promise<SkillIndexEntry[]> {
  const { rootDir, fs } = options;
  if (!(await fs.directoryExists(rootDir))) return [];
  const folders = (await fs.listSubdirectories(rootDir)).slice().sort();
  const out: SkillIndexEntry[] = [];
  for (const folderName of folders) {
    const entry = await readSkillIndexEntry({
      folderPath: fs.join(rootDir, folderName),
      id: folderName as SkillId,
      fs,
    });
    out.push(entry);
  }
  return out;
}

interface ReadEntryOptions {
  readonly folderPath: string;
  readonly id: SkillId;
  readonly fs: SkillFsPort;
}

/**
 * Read a single skill folder's frontmatter into a {@link SkillIndexEntry}.
 * Exposed so {@link buildSkillIndex} and the engine's `load` path can
 * share validation logic.
 */
export async function readSkillIndexEntry(
  options: ReadEntryOptions,
): Promise<SkillIndexEntry> {
  const { folderPath, id, fs } = options;
  const skillMdPath = fs.join(folderPath, 'SKILL.md');
  if (!(await fs.fileExists(skillMdPath))) {
    throw new SkillLoadError(
      'skill folder is missing SKILL.md',
      folderPath,
    );
  }
  const contents = await fs.readTextFile(skillMdPath);
  const { frontmatter } = parseSkillMarkdown(contents, skillMdPath);
  return {
    id,
    name: frontmatter.name,
    description: frontmatter.description,
  };
}
