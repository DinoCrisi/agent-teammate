/**
 * JSON-Schema-style validator for `AgentConfig[]` configuration files.
 *
 * The Agent Swarm Framework persists agent configurations as a single
 * JSON document (Requirement 6.1). On load, we must reject any document
 * that does not match the agreed shape and report which JSON path is at
 * fault (Requirement 6.5). We keep the validator hand-rolled — and with
 * zero runtime dependencies — so the error path can carry exact location
 * information without pulling in an Ajv-class library.
 *
 * The shape mirrors {@link AgentConfig} from `src/shared/types.ts`:
 *
 *   AgentConfig := {
 *     id:       string (non-empty)
 *     name:     string (non-empty)
 *     platform: string (non-empty)
 *     persona:  { systemPrompt: string, description: string, tags: string[] }
 *     api:      { baseUrl: string, apiKey: string, model: string }
 *     skills:   string[]
 *     plugins:  string[]
 *   }
 *
 * Validation is *strict*: unknown keys are rejected so that the
 * canonical form produced by `serialize` is the only legal input shape.
 * Without this, `serialize(deserialize(s)) === s` (Requirement 6.4) would
 * be unprovable on inputs containing extra keys.
 *
 * Validates: Requirements 6.1, 6.5
 */

import type { AgentConfig, AgentApi, AgentPersona } from '../shared/types';

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

/**
 * Thrown by the validator when an input document does not match the
 * configuration schema. `path` is a JSON-pointer-style string locating
 * the first offending node, e.g. `/2/api/baseUrl` or `/0/skills/3`.
 * The empty string `''` denotes the root.
 */
export class SchemaValidationError extends Error {
  public readonly path: string;

  public constructor(message: string, path: string) {
    super(`${message} (at '${path || '/'}')`);
    this.name = 'SchemaValidationError';
    this.path = path;
  }
}

// ---------------------------------------------------------------------------
// Field ordering (canonical key order, mirrored by `serialize`)
// ---------------------------------------------------------------------------

export const AGENT_CONFIG_KEYS = [
  'id',
  'name',
  'platform',
  'persona',
  'api',
  'skills',
  'plugins',
  'isCoordinator',
] as const;

export const PERSONA_KEYS = ['systemPrompt', 'description', 'tags'] as const;

export const API_KEYS = ['baseUrl', 'apiKey', 'model'] as const;

const AGENT_CONFIG_KEYS_SET: ReadonlySet<string> = new Set<string>(AGENT_CONFIG_KEYS);
const PERSONA_KEYS_SET: ReadonlySet<string> = new Set<string>(PERSONA_KEYS);
const API_KEYS_SET: ReadonlySet<string> = new Set<string>(API_KEYS);

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validate that `value` is a well-formed `AgentConfig[]`. Returns the
 * value cast to the typed shape on success; throws
 * {@link SchemaValidationError} otherwise.
 */
export function validateAgentConfigArray(value: unknown): AgentConfig[] {
  if (!Array.isArray(value)) {
    throw new SchemaValidationError('expected array of AgentConfig at root', '');
  }
  const out: AgentConfig[] = [];
  for (let i = 0; i < value.length; i += 1) {
    out.push(validateAgentConfig(value[i], `/${i}`));
  }
  return out;
}

function validateAgentConfig(value: unknown, path: string): AgentConfig {
  const obj = expectObject(value, path);
  rejectUnknownKeys(obj, AGENT_CONFIG_KEYS_SET, path);

  const id = expectNonEmptyString(obj.id, joinPath(path, 'id'));
  const name = expectNonEmptyString(obj.name, joinPath(path, 'name'));
  const platform = expectNonEmptyString(obj.platform, joinPath(path, 'platform'));
  const persona = validatePersona(obj.persona, joinPath(path, 'persona'));
  const api = validateApi(obj.api, joinPath(path, 'api'));
  const skills = expectStringArray(obj.skills, joinPath(path, 'skills'));
  const plugins = expectStringArray(obj.plugins, joinPath(path, 'plugins'));
  const isCoordinator: boolean | undefined =
    obj.isCoordinator === true ? true : obj.isCoordinator === false ? false : undefined;

  return { id, name, platform, persona, api, skills, plugins, isCoordinator };
}

function validatePersona(value: unknown, path: string): AgentPersona {
  const obj = expectObject(value, path);
  rejectUnknownKeys(obj, PERSONA_KEYS_SET, path);
  return {
    systemPrompt: expectString(obj.systemPrompt, joinPath(path, 'systemPrompt')),
    description: expectString(obj.description, joinPath(path, 'description')),
    tags: expectStringArray(obj.tags, joinPath(path, 'tags')),
  };
}

function validateApi(value: unknown, path: string): AgentApi {
  const obj = expectObject(value, path);
  rejectUnknownKeys(obj, API_KEYS_SET, path);
  return {
    baseUrl: expectString(obj.baseUrl, joinPath(path, 'baseUrl')),
    apiKey: expectString(obj.apiKey, joinPath(path, 'apiKey')),
    model: expectString(obj.model, joinPath(path, 'model')),
  };
}

// ---------------------------------------------------------------------------
// Primitive expectations
// ---------------------------------------------------------------------------

function expectObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SchemaValidationError('expected object', path);
  }
  return value as Record<string, unknown>;
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new SchemaValidationError('expected string', path);
  }
  return value;
}

function expectNonEmptyString(value: unknown, path: string): string {
  const s = expectString(value, path);
  if (s.length === 0) {
    throw new SchemaValidationError('expected non-empty string', path);
  }
  return s;
}

function expectStringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new SchemaValidationError('expected array of strings', path);
  }
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    out.push(expectString(value[i], `${path}/${i}`));
  }
  return out;
}

function rejectUnknownKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new SchemaValidationError(`unknown key: ${key}`, joinPath(path, key));
    }
  }
}

function joinPath(parent: string, child: string): string {
  return `${parent}/${child}`;
}
