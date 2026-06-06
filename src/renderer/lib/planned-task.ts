/**
 * Parse HermesPet-style ```tasks fenced blocks from assistant markdown.
 *
 * Example:
 * ```tasks
 * - title: Review PR #42
 *   mode: claude
 *   priority: high
 * - title: Write tests
 *   agent: @qa
 * ```
 */

export interface PlannedTask {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  /** Target CLI id, platform string, or agent name (e.g. claude, @worker). */
  readonly mode?: string;
  readonly priority?: 'low' | 'normal' | 'high';
  readonly pinned?: boolean;
}

export interface ParsedMessageSegment {
  readonly kind: 'text' | 'tasks' | 'choices';
  readonly content: string;
  readonly tasks?: readonly PlannedTask[];
  readonly choices?: readonly string[];
}

const TASKS_FENCE = /```tasks\s*\n([\s\S]*?)```/gi;

let nextTaskId = 1;

function makeTaskId(): string {
  return `pt-${nextTaskId++}-${Date.now().toString(36)}`;
}

/** Split assistant content into plain text and task-card segments. */
export function splitMessageSegments(content: string): readonly ParsedMessageSegment[] {
  const segments: ParsedMessageSegment[] = [];
  let lastIndex = 0;
  const re = new RegExp(TASKS_FENCE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const before = content.slice(lastIndex, match.index);
    if (before.trim().length > 0) {
      for (const choiceSeg of splitTextWithChoices(before.trimEnd())) {
        segments.push(choiceSeg);
      }
    }
    const yaml = match[1] ?? '';
    const tasks = parseTasksYaml(yaml);
    if (tasks.length > 0) {
      segments.push({ kind: 'tasks', content: yaml, tasks });
    }
    lastIndex = match.index + match[0].length;
  }
  const tail = content.slice(lastIndex);
  if (tail.trim().length > 0 || segments.length === 0) {
    for (const choiceSeg of splitTextWithChoices(tail.trimEnd())) {
      segments.push(choiceSeg);
    }
  }
  return segments;
}

const NUMBERED_ITEM = /^\s*(\d+)[.)]\s+(.+)$/;

function splitTextWithChoices(text: string): readonly ParsedMessageSegment[] {
  if (text.trim().length === 0) return [];
  const lines = text.split(/\r?\n/);
  const out: ParsedMessageSegment[] = [];
  let buffer: string[] = [];
  let i = 0;

  const flushText = (): void => {
    const joined = buffer.join('\n').trimEnd();
    if (joined.trim().length > 0) out.push({ kind: 'text', content: joined });
    buffer = [];
  };

  while (i < lines.length) {
    const match = lines[i]?.match(NUMBERED_ITEM);
    if (match === null) {
      buffer.push(lines[i] ?? '');
      i += 1;
      continue;
    }
    const items: string[] = [];
    let j = i;
    while (j < lines.length) {
      const line = lines[j];
      if (line === undefined) break;
      const m = line.match(NUMBERED_ITEM);
      if (m === null) break;
      items.push(m[2]?.trim() ?? '');
      j += 1;
    }
    if (items.length >= 2) {
      flushText();
      out.push({ kind: 'choices', content: items.join('\n'), choices: items });
      i = j;
      continue;
    }
    buffer.push(lines[i] ?? '');
    i += 1;
  }
  flushText();
  return out;
}

/** Parse a ```tasks body (YAML-ish list). */
export function parseTasksYaml(raw: string): PlannedTask[] {
  const lines = raw.split(/\r?\n/);
  const items: Array<Record<string, string>> = [];
  let current: Record<string, string> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;

    if (/^-\s/.test(trimmed)) {
      if (current !== null) items.push(current);
      current = {};
      const rest = trimmed.replace(/^-\s*/, '');
      if (rest.includes(':')) {
        const kv = parseKeyValue(rest);
        if (kv !== null) current[kv.key] = kv.value;
      } else if (rest.length > 0) {
        current.title = rest;
      }
      continue;
    }

    if (current === null) {
      current = {};
    }
    const kv = parseKeyValue(trimmed);
    if (kv !== null) current[kv.key] = kv.value;
  }
  if (current !== null) items.push(current);

  return items
    .map((item) => materializeTask(item))
    .filter((t): t is PlannedTask => t !== null);
}

function parseKeyValue(line: string): { key: string; value: string } | null {
  const idx = line.indexOf(':');
  if (idx <= 0) return null;
  const key = line.slice(0, idx).trim().toLowerCase();
  let value = line.slice(idx + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return { key, value };
}

function materializeTask(item: Record<string, string>): PlannedTask | null {
  const title =
    item.title ?? item.name ?? item.goal ?? item.task ?? item.label ?? '';
  if (title.trim().length === 0) return null;

  const mode =
    item.mode ?? item.agent ?? item.platform ?? item.cli ?? undefined;
  const priorityRaw = (item.priority ?? item.urgency ?? 'normal').toLowerCase();
  const priority =
    priorityRaw === 'high' || priorityRaw === 'low'
      ? (priorityRaw as 'high' | 'low')
      : 'normal';

  const pinned =
    item.pinned === 'true' ||
    item.pin === 'true' ||
    item.pinned === 'yes';

  return {
    id: item.id?.trim() || makeTaskId(),
    title: title.trim(),
    description: item.description ?? item.desc ?? item.detail ?? undefined,
    mode: mode?.trim(),
    priority,
    pinned: pinned || undefined,
  };
}

/** Strip ```tasks blocks for plain-text preview / notifications. */
export function stripTasksBlocks(content: string): string {
  return content.replace(TASKS_FENCE, '').trim();
}
