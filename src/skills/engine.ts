/**
 * Skill engine — owns the on-disk skill catalogue and exposes the
 * progressive-disclosure API described in design.md §Components and
 * Interfaces.
 *
 * Boundaries enforced here:
 *   - `buildIndex` reads only the frontmatter of every `SKILL.md`
 *     (delegated to `loader.ts`).
 *   - `load(id)` reads the full `SKILL.md` for a single skill and
 *     enumerates its bundled files, but does **not** open any
 *     bundled file content (Requirement 9.5).
 *   - `readBundledFile(id, relPath)` is the only path that reads a
 *     non-`SKILL.md` file, and it does so on demand (Requirement 9.5).
 *
 * The engine supports an optional read-observer for property tests so
 * Property 29 ("Bundled files are only read when referenced") can
 * assert against an exact, ordered call log.
 *
 * Validates: Requirements 9.4, 9.5
 */

import type {
  SkillId,
  SkillIndexEntry,
  SkillManifest,
} from '../shared/types';
import { SkillLoadError } from './errors';
import type { SkillFsPort } from './fs-port';
import { parseSkillMarkdown } from './frontmatter';
import { buildSkillIndex, readSkillIndexEntry } from './loader';

export interface SkillEngineOptions {
  /** Root directory under which each immediate child is a skill folder. */
  readonly rootDir: string;
  /** Filesystem port. */
  readonly fs: SkillFsPort;
  /**
   * Optional observer invoked every time a non-`SKILL.md` file is read
   * via {@link SkillEngine.readBundledFile}. Used by property tests to
   * detect unwanted eager reads.
   */
  readonly onBundledFileRead?: (skillId: SkillId, relPath: string) => void;
}

export interface SkillEngine {
  /** Build the lightweight Skill Index (frontmatter only). */
  buildIndex(): Promise<SkillIndexEntry[]>;

  /** Resolve a skill folder into an in-memory {@link SkillManifest}. */
  load(id: SkillId): Promise<SkillManifest>;

  /**
   * Read a bundled file relative to the skill's folder. Throws
   * {@link SkillLoadError} when the file is absent or the relative
   * path escapes the skill folder.
   */
  readBundledFile(id: SkillId, relPath: string): Promise<string>;
}

const SKILL_MD_FILENAME = 'SKILL.md';

/** Factory for the default disk-backed skill engine. */
export function createSkillEngine(options: SkillEngineOptions): SkillEngine {
  const { rootDir, fs, onBundledFileRead } = options;

  const folderPathFor = (id: SkillId): string => fs.join(rootDir, id);

  return {
    async buildIndex(): Promise<SkillIndexEntry[]> {
      return buildSkillIndex({ rootDir, fs });
    },

    async load(id: SkillId): Promise<SkillManifest> {
      const folderPath = folderPathFor(id);
      if (!(await fs.directoryExists(folderPath))) {
        throw new SkillLoadError('skill folder does not exist', folderPath);
      }
      // Validate the index entry (also reads SKILL.md frontmatter).
      // We then re-read the file to keep the body intact — buildIndex
      // does not retain it.
      await readSkillIndexEntry({ folderPath, id, fs });
      const skillMdPath = fs.join(folderPath, SKILL_MD_FILENAME);
      const contents = await fs.readTextFile(skillMdPath);
      const { frontmatter, body } = parseSkillMarkdown(contents, skillMdPath);

      const allFiles = await fs.listFilesRecursive(folderPath);
      const bundledFiles = allFiles
        .filter((p) => p !== SKILL_MD_FILENAME)
        .slice()
        .sort();

      return {
        id,
        folderPath,
        frontmatter,
        body,
        bundledFiles,
      };
    },

    async readBundledFile(id: SkillId, relPath: string): Promise<string> {
      validateRelPath(relPath, folderPathFor(id));
      onBundledFileRead?.(id, relPath);
      const absPath = fs.join(folderPathFor(id), relPath);
      if (!(await fs.fileExists(absPath))) {
        throw new SkillLoadError(
          `bundled file not found: ${relPath}`,
          absPath,
        );
      }
      return fs.readTextFile(absPath);
    },
  };
}

/**
 * Reject relative paths that would escape the skill folder. We only
 * support forward-slash relative paths emitted by `listFilesRecursive`
 * (which itself is normalized to forward slashes).
 */
function validateRelPath(relPath: string, folderPath: string): void {
  if (relPath.length === 0) {
    throw new SkillLoadError('bundled file path must be non-empty', folderPath);
  }
  if (relPath === SKILL_MD_FILENAME) {
    // SKILL.md must always be loaded via `load`, not as a bundled file,
    // so observers do not double-count it.
    throw new SkillLoadError(
      'SKILL.md must be loaded via SkillEngine.load',
      folderPath,
    );
  }
  if (relPath.startsWith('/') || relPath.includes('\\')) {
    throw new SkillLoadError('bundled file path must be relative and POSIX', folderPath);
  }
  const segments = relPath.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      throw new SkillLoadError(
        `bundled file path must not traverse: ${relPath}`,
        folderPath,
      );
    }
  }
}
