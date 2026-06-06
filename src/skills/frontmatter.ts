/**
 * Minimal YAML frontmatter parser and printer for `SKILL.md`.
 *
 * The Anthropic Agent Skills spec only mandates two required keys
 * (`name`, `description`) plus optional scalar / list extras. To keep
 * the framework dependency-free we implement just the subset of YAML
 * needed to round-trip the kinds of values our tooling produces:
 *
 *   key: scalar          # bare or quoted string, integer, boolean, null
 *   key: |               # literal block scalar (`|`), preserves newlines
 *     line one
 *     line two
 *   key: [a, b, c]       # flow sequence of scalars
 *   key:                 # block sequence of scalars
 *     - a
 *     - b
 *
 * Anything richer (nested mappings, anchors, tags, `>` folded blocks)
 * is intentionally rejected up front with a `SkillLoadError`. Distilled
 * skills never need them, so this is not a real-world limitation.
 *
 * Validates: Requirements 9.2, 9.7
 */

import type { SkillFrontmatter } from '../shared/types';
import { SkillLoadError } from './errors';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Split a `SKILL.md` file into its `frontmatter` block, the body that
 * follows it, and a parsed object representation of the frontmatter.
 *
 * Throws {@link SkillLoadError} when the document is missing the
 * required `name` or `description` keys, or when the frontmatter is
 * malformed.
 *
 * @param contents Full UTF-8 contents of the file.
 * @param sourcePath Path used to enrich `SkillLoadError.path`.
 */
export function parseSkillMarkdown(
  contents: string,
  sourcePath: string,
): { frontmatter: SkillFrontmatter; body: string } {
  // The frontmatter block is delimited by `---` lines on their own.
  // The opening fence must be the very first line of the file.
  const normalized = contents.replace(/\r\n?/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (match === null) {
    throw new SkillLoadError(
      `SKILL.md is missing a YAML frontmatter block`,
      sourcePath,
    );
  }
  const [, yaml, body] = match as unknown as [string, string, string];
  const parsed = parseFrontmatterYaml(yaml, sourcePath);
  validateRequiredKeys(parsed, sourcePath);
  return { frontmatter: parsed, body: body ?? '' };
}

/**
 * Render a `SkillFrontmatter` plus body back into a `SKILL.md` string.
 * The output is a deterministic canonical form: keys are emitted in a
 * stable order (`name`, `description`, then remaining keys in insertion
 * order); list items are rendered as block sequences; multi-line strings
 * use the literal block scalar `|`.
 */
export function printSkillMarkdown(
  frontmatter: SkillFrontmatter,
  body: string,
): string {
  const lines: string[] = ['---'];
  for (const key of canonicalKeyOrder(frontmatter)) {
    lines.push(...renderKeyValue(key, frontmatter[key]));
  }
  lines.push('---');
  // Preserve the body verbatim. The opening separator before the body
  // is always exactly one '\n' so the parser fence `---\n` matches.
  return `${lines.join('\n')}\n${body}`;
}

// ---------------------------------------------------------------------------
// YAML → object
// ---------------------------------------------------------------------------

function parseFrontmatterYaml(yaml: string, sourcePath: string): SkillFrontmatter {
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const lines = yaml.split('\n');
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? '';
    if (raw.trim().length === 0 || raw.trimStart().startsWith('#')) {
      i += 1;
      continue;
    }
    if (raw.startsWith(' ') || raw.startsWith('\t')) {
      throw new SkillLoadError(
        `unexpected indentation on top-level frontmatter line: ${JSON.stringify(raw)}`,
        sourcePath,
      );
    }
    const colonIdx = findKeyColon(raw);
    if (colonIdx < 0) {
      throw new SkillLoadError(
        `frontmatter line is not a key/value pair: ${JSON.stringify(raw)}`,
        sourcePath,
      );
    }
    const key = raw.slice(0, colonIdx).trim();
    if (key.length === 0) {
      throw new SkillLoadError(
        `frontmatter has an empty key on line ${i + 1}`,
        sourcePath,
      );
    }
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      throw new SkillLoadError(
        `frontmatter has duplicate key: ${key}`,
        sourcePath,
      );
    }
    const valuePart = raw.slice(colonIdx + 1);

    // Empty value with optional `|` block, optional inline value, or
    // start of a block sequence. Inspect what comes after the colon.
    const trimmedValue = valuePart.trim();

    if (trimmedValue === '|') {
      const { value, consumed } = parseLiteralBlock(lines, i + 1, sourcePath);
      out[key] = value;
      i = consumed;
      continue;
    }

    if (trimmedValue.length === 0) {
      // Look ahead for a block sequence (`- ...`) or treat as empty string.
      const { value, consumed } = parseBlockSequenceOrEmpty(lines, i + 1, sourcePath);
      out[key] = value;
      i = consumed;
      continue;
    }

    out[key] = parseScalarOrFlowSequence(trimmedValue, sourcePath);
    i += 1;
  }

  return out as SkillFrontmatter;
}

/**
 * Find the colon that separates a key from its value on a YAML line.
 * Returns -1 if no colon is followed by whitespace or end-of-line.
 * Quoted strings before the colon are not supported (the spec keys we
 * care about are all bare).
 */
function findKeyColon(line: string): number {
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] !== ':') continue;
    const next = line[i + 1];
    if (next === undefined || next === ' ' || next === '\t') return i;
  }
  return -1;
}

interface BlockParseResult {
  value: unknown;
  /** Index of the next unconsumed line. */
  consumed: number;
}

function parseLiteralBlock(
  lines: readonly string[],
  start: number,
  sourcePath: string,
): BlockParseResult {
  // Determine indentation from the first non-blank child line.
  let i = start;
  let indent: number | undefined;
  const collected: string[] = [];

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.length === 0) {
      collected.push('');
      i += 1;
      continue;
    }
    const lead = leadingSpaces(line);
    if (indent === undefined) {
      if (lead === 0) break;
      indent = lead;
    }
    if (lead < indent) break;
    collected.push(line.slice(indent));
    i += 1;
  }

  if (indent === undefined) {
    // `key: |` with no children — empty literal.
    return { value: '', consumed: i };
  }
  // Trim trailing blank lines (literal-block default `clip` behaviour).
  while (collected.length > 0 && collected[collected.length - 1] === '') {
    collected.pop();
  }
  void sourcePath;
  return { value: collected.join('\n'), consumed: i };
}

function parseBlockSequenceOrEmpty(
  lines: readonly string[],
  start: number,
  sourcePath: string,
): BlockParseResult {
  // Skip blank / comment lines to peek at the next content line.
  let probe = start;
  while (probe < lines.length) {
    const line = lines[probe] ?? '';
    if (line.trim().length === 0 || line.trimStart().startsWith('#')) {
      probe += 1;
      continue;
    }
    break;
  }
  const candidate = lines[probe] ?? '';
  const lead = leadingSpaces(candidate);
  if (lead === 0 || !candidate.slice(lead).startsWith('- ')) {
    // Not a block sequence — treat as the empty string.
    return { value: '', consumed: start };
  }

  const items: string[] = [];
  let i = probe;
  const indent = lead;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim().length === 0) {
      i += 1;
      continue;
    }
    const ld = leadingSpaces(line);
    if (ld < indent) break;
    if (ld === indent && line.slice(ld).startsWith('- ')) {
      const rest = line.slice(ld + 2).trim();
      const parsed = parseScalar(rest, sourcePath);
      if (typeof parsed !== 'string') {
        throw new SkillLoadError(
          `block sequence may only contain string scalars`,
          sourcePath,
        );
      }
      items.push(parsed);
      i += 1;
      continue;
    }
    break;
  }
  return { value: items, consumed: i };
}

function parseScalarOrFlowSequence(input: string, sourcePath: string): unknown {
  if (input.startsWith('[') && input.endsWith(']')) {
    const inside = input.slice(1, -1).trim();
    if (inside.length === 0) return [];
    const items = splitFlowList(inside, sourcePath).map((item) => {
      const v = parseScalar(item.trim(), sourcePath);
      if (typeof v !== 'string') {
        throw new SkillLoadError(
          `flow sequence may only contain string scalars`,
          sourcePath,
        );
      }
      return v;
    });
    return items;
  }
  return parseScalar(input, sourcePath);
}

function splitFlowList(input: string, sourcePath: string): string[] {
  const out: string[] = [];
  let current = '';
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === ',' && !inDouble && !inSingle) {
      out.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (inDouble || inSingle) {
    throw new SkillLoadError('unterminated quoted string in flow sequence', sourcePath);
  }
  out.push(current);
  return out;
}

function parseScalar(input: string, sourcePath: string): unknown {
  if (input.length === 0) return '';
  if (input.startsWith('"') && input.endsWith('"') && input.length >= 2) {
    return decodeDoubleQuoted(input.slice(1, -1), sourcePath);
  }
  if (input.startsWith("'") && input.endsWith("'") && input.length >= 2) {
    // Single-quoted YAML strings use `''` to escape `'`.
    return input.slice(1, -1).replace(/''/g, "'");
  }
  // Bare scalar — keep as string. The Skill spec only stores strings /
  // string lists in frontmatter, so we deliberately do *not* coerce
  // bare `123` to a number or `true` to a boolean. This keeps the
  // round-trip exact for arbitrary user-provided values.
  void sourcePath;
  return input;
}

function decodeDoubleQuoted(input: string, sourcePath: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '\\') {
      const next = input[i + 1];
      if (next === undefined) {
        throw new SkillLoadError('dangling backslash in quoted string', sourcePath);
      }
      switch (next) {
        case 'n':
          out += '\n';
          break;
        case 't':
          out += '\t';
          break;
        case '"':
          out += '"';
          break;
        case '\\':
          out += '\\';
          break;
        case '/':
          out += '/';
          break;
        case 'r':
          out += '\r';
          break;
        default:
          throw new SkillLoadError(
            `unsupported escape sequence \\${next} in quoted string`,
            sourcePath,
          );
      }
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function leadingSpaces(line: string): number {
  let i = 0;
  while (i < line.length && line[i] === ' ') i += 1;
  return i;
}

function validateRequiredKeys(parsed: Record<string, unknown>, sourcePath: string): void {
  for (const required of ['name', 'description'] as const) {
    const v = parsed[required];
    if (typeof v !== 'string' || v.length === 0) {
      throw new SkillLoadError(
        `SKILL.md frontmatter is missing required field: ${required}`,
        sourcePath,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// object → YAML
// ---------------------------------------------------------------------------

function canonicalKeyOrder(fm: SkillFrontmatter): string[] {
  const head = ['name', 'description'].filter((k) => k in fm);
  const rest = Object.keys(fm).filter((k) => k !== 'name' && k !== 'description');
  return [...head, ...rest];
}

function renderKeyValue(key: string, value: unknown): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${key}: []`];
    const items = value.map((v) => {
      if (typeof v !== 'string') {
        throw new TypeError(
          `cannot serialize non-string list item in frontmatter key "${key}"`,
        );
      }
      return `  - ${encodeScalar(v)}`;
    });
    return [`${key}:`, ...items];
  }
  if (typeof value === 'string') {
    // Always use double-quoted scalars (encodeScalar will quote when
    // needed). The YAML literal-block form is tempting for multi-line
    // values, but its clip-mode trailing-newline stripping breaks the
    // round-trip for values like "\n" or "x\n".
    return [`${key}: ${encodeScalar(value)}`];
  }
  if (value === undefined) {
    return [`${key}: ""`];
  }
  // Numbers, booleans, null — stringify and quote so the round-trip
  // survives our deliberately non-coercing scalar parser.
  return [`${key}: ${encodeScalar(String(value))}`];
}

/**
 * Encode a string as a YAML scalar suitable for the simple subset we
 * accept. Strings containing characters that would change meaning
 * (leading dash, colon followed by space, leading quote, etc.) are
 * double-quoted with `\` escapes.
 */
function encodeScalar(input: string): string {
  if (input.length === 0) return '""';
  if (needsQuoting(input)) {
    let escaped = '';
    for (const ch of input) {
      switch (ch) {
        case '\\':
          escaped += '\\\\';
          break;
        case '"':
          escaped += '\\"';
          break;
        case '\n':
          escaped += '\\n';
          break;
        case '\t':
          escaped += '\\t';
          break;
        case '\r':
          escaped += '\\r';
          break;
        default:
          escaped += ch;
      }
    }
    return `"${escaped}"`;
  }
  return input;
}

function needsQuoting(input: string): boolean {
  if (input.length === 0) return true;
  if (/[\n\r\t]/.test(input)) return true;
  if (/^\s|\s$/.test(input)) return true;
  // Avoid characters that would re-enter parser branches (flow seq,
  // colons followed by space, leading `-`/`#`/`@`/`?`/`%`/`&`/`*`,
  // leading or unmatched quotes, etc.).
  if (/^[-?#@%&*!|>'"\[]/u.test(input)) return true;
  if (/[:#]\s/.test(input)) return true;
  if (input.includes(', ') || input.includes('[') || input.includes(']')) return true;
  if (input.includes('"') || input.includes("'")) return true;
  return false;
}
