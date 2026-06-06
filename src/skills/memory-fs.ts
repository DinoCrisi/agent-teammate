/**
 * In-memory implementation of {@link SkillFsPort} for tests.
 *
 * Models a flat path → contents map. Directories are *implicit* — they
 * exist when at least one file path uses them as a prefix. This keeps
 * the helper minimal while still supporting the `directoryExists` /
 * `listSubdirectories` queries the loader needs.
 *
 * Paths are normalized to forward-slash POSIX form. The filesystem is
 * intentionally case-sensitive so test cases match the engine's
 * expectations on Linux and macOS.
 *
 * Test-only: not exported from `index.ts`; consumed by `*.test.ts`
 * files that import `./memory-fs.ts` directly.
 */

import type { SkillFsPort } from './fs-port';

export class MemorySkillFs implements SkillFsPort {
  private readonly files = new Map<string, string>();

  /** Path-segment join with POSIX semantics. Empty / `.` segments are dropped. */
  join(...parts: string[]): string {
    const cleaned: string[] = [];
    for (const part of parts) {
      if (part === undefined || part === null) continue;
      const norm = part.replace(/\\/g, '/');
      if (norm.length === 0 || norm === '.') continue;
      cleaned.push(stripTrailingSlash(norm));
    }
    if (cleaned.length === 0) return '';
    const joined = cleaned.join('/').replace(/\/+/g, '/');
    return joined;
  }

  /** Seed a file. Intermediate directories are created implicitly. */
  setFile(path: string, content: string): void {
    this.files.set(normalize(path), content);
  }

  /** Remove a file. Idempotent. */
  removeFile(path: string): void {
    this.files.delete(normalize(path));
  }

  async readTextFile(path: string): Promise<string> {
    const key = normalize(path);
    const v = this.files.get(key);
    if (v === undefined) {
      throw new Error(`MemorySkillFs: missing file ${key}`);
    }
    return v;
  }

  async writeTextFile(path: string, content: string): Promise<void> {
    this.files.set(normalize(path), content);
  }

  async fileExists(path: string): Promise<boolean> {
    return this.files.has(normalize(path));
  }

  async directoryExists(path: string): Promise<boolean> {
    const prefix = withTrailingSlash(normalize(path));
    if (prefix === '/') return this.files.size > 0;
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  }

  async listSubdirectories(path: string): Promise<string[]> {
    const prefix = withTrailingSlash(normalize(path));
    const seen = new Set<string>();
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) continue; // top-level file, not a dir
      seen.add(rest.slice(0, slash));
    }
    return [...seen];
  }

  async listFilesRecursive(path: string): Promise<string[]> {
    const prefix = withTrailingSlash(normalize(path));
    const out: string[] = [];
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue;
      out.push(key.slice(prefix.length));
    }
    return out.sort();
  }

  /** Snapshot of every file path → content. Useful for test assertions. */
  snapshot(): ReadonlyMap<string, string> {
    return new Map(this.files);
  }
}

function normalize(path: string): string {
  let p = path.replace(/\\/g, '/');
  // Collapse repeated slashes and drop a leading slash so all keys
  // share the same prefix shape.
  p = p.replace(/\/+/g, '/');
  if (p.startsWith('/')) p = p.slice(1);
  return stripTrailingSlash(p);
}

function stripTrailingSlash(p: string): string {
  return p.endsWith('/') && p.length > 1 ? p.slice(0, -1) : p;
}

function withTrailingSlash(p: string): string {
  if (p.length === 0) return '';
  return p.endsWith('/') ? p : `${p}/`;
}
