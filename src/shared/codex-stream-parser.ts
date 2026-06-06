/**
 * Parse Codex `exec --json` NDJSON stdout for tool events (HermesPet CodexClient port).
 */

import type { ToolStartedPayload } from './assistant-runtime-types';
import { toolArgSummary } from './tool-arg-summary';
import { toolKindFromName } from './tool-kind';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function codexArgSummary(item: Record<string, unknown>): string {
  const itemType = asString(item.type);
  const name = asString(item.name, itemType || 'tool');
  const fromToolArg = toolArgSummary(name, item);
  if (fromToolArg.length > 0) return fromToolArg;
  const command = asString(item.command);
  if (command.length > 0) return toolArgSummary('Bash', { command });
  const path = asString(item.path) || asString(item.file_path);
  if (path.length > 0) return toolArgSummary('Read', { file_path: path });
  const query = asString(item.query) || asString(item.url);
  if (query.length > 0) return toolArgSummary('WebSearch', { query });
  return name;
}

function toolPayloadFromItem(item: Record<string, unknown>): ToolStartedPayload | null {
  const itemType = asString(item.type);
  if (itemType === 'agent_message' || itemType === 'reasoning') return null;

  const id = asString(item.id) || asString(item.tool_use_id) || itemType;
  const name = asString(item.name, itemType || 'tool');
  const arg = codexArgSummary(item);
  const filePath =
    asString(item.file_path) || asString(item.path) || (arg.includes('/') ? arg : '');
  return {
    id,
    name,
    arg,
    filePath,
    kind: toolKindFromName(name),
  };
}

export interface CodexStreamParserCallbacks {
  readonly onToolStarted?: (tool: ToolStartedPayload) => void;
  readonly onToolEnded?: (toolId: string) => void;
}

/** Stateful parser for Codex JSON lines on stdout. */
export class CodexStreamParser {
  private buffer = '';
  private readonly startedToolIds = new Set<string>();
  private readonly endedToolIds = new Set<string>();
  private readonly callbacks: CodexStreamParserCallbacks;

  constructor(callbacks: CodexStreamParserCallbacks = {}) {
    this.callbacks = callbacks;
  }

  push(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length > 0) this.processLine(trimmed);
    }
  }

  flush(): void {
    const rest = this.buffer.trim();
    if (rest.length > 0) this.processLine(rest);
    this.buffer = '';
  }

  private processLine(line: string): void {
    let event: Record<string, unknown> | null = null;
    try {
      event = asRecord(JSON.parse(line));
    } catch {
      return;
    }
    if (event === null) return;

    const type = asString(event.type);
    if (type !== 'item.started' && type !== 'item.completed') return;

    const item = asRecord(event.item);
    if (item === null) return;

    const itemType = asString(item.type);
    if (itemType === 'agent_message' || itemType === 'reasoning') return;

    const toolId = asString(item.id) || asString(item.tool_use_id) || itemType;
    if (type === 'item.started') {
      if (this.startedToolIds.has(toolId)) return;
      this.startedToolIds.add(toolId);
      const payload = toolPayloadFromItem(item);
      if (payload !== null) this.callbacks.onToolStarted?.(payload);
      return;
    }

    if (this.endedToolIds.has(toolId)) return;
    this.endedToolIds.add(toolId);
    this.callbacks.onToolEnded?.(toolId);
  }
}
