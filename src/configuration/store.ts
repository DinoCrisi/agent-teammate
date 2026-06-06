/**
 * `ConfigStore` — load, save, serialize, and deserialize the user's
 * agent configuration document.
 *
 * The store is responsible for two persistence concerns:
 *   1. Reading and writing the configuration JSON file on disk
 *      (Requirements 6.1, 6.2).
 *   2. Performing schema validation and exposing pure round-trippable
 *      `serialize` / `deserialize` functions (Requirements 6.3, 6.4, 6.5).
 *
 * The pure functions are split out from disk I/O so they can be exercised
 * by property-based tests without touching the filesystem.
 *
 * **Canonical form.** `serialize` emits a deterministic JSON document:
 *   - top-level array of `AgentConfig`, in the input order
 *   - each `AgentConfig` lists its keys in the order declared by
 *     {@link AGENT_CONFIG_KEYS}
 *   - nested `persona` and `api` objects respect {@link PERSONA_KEYS}
 *     and {@link API_KEYS} respectively
 *   - `JSON.stringify` is used with no indentation (`indent === undefined`)
 *
 * Combined with `deserialize` validating *and rejecting unknown keys*,
 * this canonical form is the unique fixed point that makes
 * `serialize(deserialize(s)) === s` provable for every `s` produced by
 * `serialize` (Requirement 6.4).
 *
 * Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5
 */

import type { AgentConfig } from '../shared/types';
import {
  AGENT_CONFIG_KEYS,
  API_KEYS,
  PERSONA_KEYS,
  SchemaValidationError,
  validateAgentConfigArray,
} from './schema';

// ---------------------------------------------------------------------------
// Pure serialization (no I/O)
// ---------------------------------------------------------------------------

/**
 * Serialize an array of {@link AgentConfig} into the canonical JSON form
 * described in the file-level comment. Always succeeds for well-typed
 * input; the result is a string that {@link deserialize} accepts.
 */
export function serialize(configs: AgentConfig[]): string {
  return JSON.stringify(configs.map(canonicalizeConfig));
}

/**
 * Parse a JSON string into a validated array of {@link AgentConfig}.
 *
 * Throws {@link SchemaValidationError} carrying a JSON-pointer path to
 * the offending node when the input is not valid JSON or does not match
 * the configuration schema (Requirement 6.5).
 */
export function deserialize(s: string): AgentConfig[] {
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new SchemaValidationError(`invalid JSON: ${message}`, '');
  }
  return validateAgentConfigArray(raw);
}

// ---------------------------------------------------------------------------
// File-backed `ConfigStore`
// ---------------------------------------------------------------------------

/**
 * Minimal filesystem facade so the store can be unit-tested in memory.
 * Mirrors the subset of `node:fs/promises` we actually use.
 */
export interface FileSystemPort {
  readFile(path: string): Promise<string>;
  writeFile(path: string, contents: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

/** Public interface of the configuration store. */
export interface ConfigStore {
  load(): Promise<AgentConfig[]>;
  save(configs: AgentConfig[]): Promise<void>;
  serialize(configs: AgentConfig[]): string;
  deserialize(s: string): AgentConfig[];
}

export interface CreateConfigStoreOptions {
  filePath: string;
  fs: FileSystemPort;
}

/**
 * Build a `ConfigStore` bound to a particular file path and filesystem
 * implementation. When the file is absent on first launch, `load`
 * resolves to an empty list (Requirement 6.2 says we restore prior
 * settings; with no file, "prior settings" is the empty configuration).
 */
export function createConfigStore(options: CreateConfigStoreOptions): ConfigStore {
  const { filePath, fs } = options;

  return {
    async load(): Promise<AgentConfig[]> {
      if (!(await fs.exists(filePath))) {
        return [];
      }
      const contents = await fs.readFile(filePath);
      // `deserialize` already throws SchemaValidationError on bad input.
      return deserialize(contents);
    },

    async save(configs: AgentConfig[]): Promise<void> {
      await fs.writeFile(filePath, serialize(configs));
    },

    serialize,
    deserialize,
  };
}

// ---------------------------------------------------------------------------
// Internal canonicalization
// ---------------------------------------------------------------------------

/**
 * Return a deep copy of `cfg` whose object keys appear in the canonical
 * order. This matters because `JSON.stringify` preserves insertion order
 * for string keys, and the serialization round-trip property requires
 * a single, stable layout.
 */
function canonicalizeConfig(cfg: AgentConfig): Record<string, unknown> {
  const persona: Record<string, unknown> = {};
  for (const key of PERSONA_KEYS) {
    persona[key] = key === 'tags' ? [...cfg.persona.tags] : cfg.persona[key];
  }

  const api: Record<string, unknown> = {};
  for (const key of API_KEYS) {
    api[key] = cfg.api[key];
  }

  const out: Record<string, unknown> = {};
  for (const key of AGENT_CONFIG_KEYS) {
    switch (key) {
      case 'persona':
        out[key] = persona;
        break;
      case 'api':
        out[key] = api;
        break;
      case 'skills':
        out[key] = [...cfg.skills];
        break;
      case 'plugins':
        out[key] = [...cfg.plugins];
        break;
      default:
        out[key] = cfg[key];
        break;
    }
  }
  return out;
}
