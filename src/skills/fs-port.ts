/**
 * Filesystem port used by the `skills` module.
 *
 * Mirrors the subset of `node:fs/promises` we actually need so the
 * loader, engine, and distiller can be exercised under property tests
 * with an in-memory implementation. A Node-backed adapter is exported
 * from `./node-fs-port.ts` for production wiring.
 */

export interface SkillFsPort {
  /** Read a UTF-8 text file. Throws when the file is missing. */
  readTextFile(path: string): Promise<string>;

  /** Write a UTF-8 text file, creating parent directories as needed. */
  writeTextFile(path: string, content: string): Promise<void>;

  /** True iff `path` denotes a regular file. */
  fileExists(path: string): Promise<boolean>;

  /** True iff `path` denotes a directory. */
  directoryExists(path: string): Promise<boolean>;

  /**
   * List the immediate child directory names of `path`.
   * Returns `[]` if `path` is missing.
   */
  listSubdirectories(path: string): Promise<string[]>;

  /**
   * List every regular file beneath `path`, returning paths relative
   * to `path`. Recurses into subdirectories. Returns `[]` if `path`
   * is missing or empty. Order is stable (lexicographic).
   */
  listFilesRecursive(path: string): Promise<string[]>;

  /** Path join; mirrors `node:path` `posix.join` semantics. */
  join(...parts: string[]): string;
}
