/**
 * Node.js filesystem implementation of {@link SkillFsPort} for production use.
 *
 * Reads and writes real files under a configurable root directory
 * (`~/.asf/skills/` by default). All paths are resolved relative to the
 * root and path-traversal attempts (e.g. `../etc/passwd`) are rejected.
 *
 * Validates: Requirements 9.3, 9.4, 9.5, 9.6, 9.7
 */

import type { SkillFsPort } from './fs-port';

// Dynamically imported so the module can be bundled for the renderer
// (which never calls these functions — the bridge path is used instead).
async function fsPromises(): Promise<typeof import('node:fs/promises')> {
  return import('node:fs/promises');
}

async function nodePath(): Promise<typeof import('node:path')> {
  return import('node:path');
}

function osHomeDir(): string {
  const g = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>) : {};
  const proc = g['process'] as { env?: Record<string, string> } | undefined;
  const env = proc?.env ?? {};
  return env['HOME'] ?? env['USERPROFILE'] ?? env['HOMEPATH'] ?? '';
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export interface NodeSkillFsOptions {
  readonly rootDir?: string;
}

export function createNodeSkillFs(options: NodeSkillFsOptions = {}): SkillFsPort {
  const root = options.rootDir ?? joinPath(osHomeDir(), '.asf', 'skills');

  return {
    async readTextFile(relPath: string): Promise<string> {
      const abs = resolveSafe(root, relPath);
      const f = await fsPromises();
      return f.readFile(abs, 'utf-8');
    },

    async writeTextFile(relPath: string, content: string): Promise<void> {
      const abs = resolveSafe(root, relPath);
      const f = await fsPromises();
      const p = await nodePath();
      await f.mkdir(p.dirname(abs), { recursive: true });
      await f.writeFile(abs, content, 'utf-8');
    },

    async fileExists(relPath: string): Promise<boolean> {
      const abs = resolveSafe(root, relPath);
      const f = await fsPromises();
      try {
        const stat = await f.stat(abs);
        return stat.isFile();
      } catch {
        return false;
      }
    },

    async directoryExists(relPath: string): Promise<boolean> {
      const abs = resolveSafe(root, relPath);
      const f = await fsPromises();
      try {
        const stat = await f.stat(abs);
        return stat.isDirectory();
      } catch {
        return false;
      }
    },

    async listSubdirectories(relPath: string): Promise<string[]> {
      const abs = resolveSafe(root, relPath);
      const f = await fsPromises();
      let entries: { name: string; isDir: boolean }[];
      try {
        const raw = await f.readdir(abs, { withFileTypes: true });
        entries = raw.map((d) => ({ name: d.name, isDir: d.isDirectory() }));
      } catch {
        return [];
      }
      return entries.filter((e) => e.isDir).map((e) => e.name).sort();
    },

    async listFilesRecursive(relPath: string): Promise<string[]> {
      const abs = resolveSafe(root, relPath);
      const out: string[] = [];
      try {
        await walkFiles(abs, '', out);
      } catch {
        return [];
      }
      return out.sort();
    },

    join(...parts: string[]): string {
      return parts
        .filter((p) => p.length > 0)
        .map((p) => p.replace(/\\/g, '/'))
        .join('/')
        .replace(/\/+/g, '/');
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function joinPath(...parts: string[]): string {
  return parts
    .filter((p) => p.length > 0)
    .join('/')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '');
}

function resolveSafe(root: string, relPath: string): string {
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = cleaned.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { resolved.pop(); continue; }
    if (seg.includes(':') || seg.includes('<') || seg.includes('>') || seg.includes('|')) {
      throw new Error(`SkillFs: illegal path segment "${seg}"`);
    }
    resolved.push(seg);
  }
  return joinPath(root, ...resolved);
}

async function walkFiles(baseDir: string, prefix: string, out: string[]): Promise<void> {
  const f = await fsPromises();
  const entries = await f.readdir(baseDir, { withFileTypes: true });
  for (const ent of entries) {
    const rel = prefix.length > 0 ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      await walkFiles(joinPath(baseDir, ent.name), rel, out);
    } else if (ent.isFile()) {
      out.push(rel);
    }
  }
}
