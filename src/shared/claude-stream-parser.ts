/**
 * Parse Claude Code `--output-format stream-json` NDJSON stdout.
 * Extended with tool_use / tool_result events (HermesPet ClaudeCodeClient).
 */

import type { ToolStartedPayload } from './assistant-runtime-types';
import { toolArgSummary } from './tool-arg-summary';
import { toolKindFromName } from './tool-kind';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseLine(line: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(line));
  } catch {
    return null;
  }
}

function extractAssistantText(event: Record<string, unknown>): string {
  const message = asRecord(event.message);
  if (message === null) return '';
  const content = Array.isArray(message.content) ? message.content : [];
  const parts: string[] = [];
  for (const blockRaw of content) {
    const block = asRecord(blockRaw);
    if (block === null) continue;
    if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
      parts.push(block.text);
    }
  }
  return parts.join('');
}

function readSessionId(event: Record<string, unknown>): string | undefined {
  const id = event.session_id ?? event.sessionId;
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

export function resolveClaudeSessionId(
  requestedResume: string | undefined,
  emitted: string | undefined,
  failed: boolean,
): string | undefined {
  if (emitted === undefined || emitted.length === 0) {
    return requestedResume;
  }
  if (
    failed &&
    requestedResume !== undefined &&
    requestedResume.length > 0 &&
    emitted !== requestedResume
  ) {
    return undefined;
  }
  return emitted;
}

export interface ClaudeStreamParserCallbacks {
  readonly onToolStarted?: (tool: ToolStartedPayload) => void;
  readonly onToolEnded?: (toolId: string) => void;
}

/** Stateful parser for incremental stdout chunks. */
export class ClaudeStreamParser {
  private buffer = '';
  private assistantTexts: string[] = [];
  private finalResult: string | null = null;
  private sessionId: string | undefined;
  private readonly startedToolIds = new Set<string>();
  private readonly endedToolIds = new Set<string>();
  private readonly callbacks: ClaudeStreamParserCallbacks;

  constructor(callbacks: ClaudeStreamParserCallbacks = {}) {
    this.callbacks = callbacks;
  }

  push(chunk: string): string {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length > 0) this.processLine(trimmed);
    }
    return this.getDisplayText();
  }

  flush(): string {
    const rest = this.buffer.trim();
    if (rest.length > 0) this.processLine(rest);
    this.buffer = '';
    return this.getDisplayText();
  }

  getDisplayText(): string {
    if (this.finalResult !== null) return this.finalResult;
    if (this.assistantTexts.length === 0) return '';
    return this.assistantTexts[this.assistantTexts.length - 1] ?? '';
  }

  getSessionId(): string | undefined {
    return this.sessionId;
  }

  resolveSessionId(requestedResume: string | undefined, failed: boolean): string | undefined {
    return resolveClaudeSessionId(requestedResume, this.sessionId, failed);
  }

  private processLine(line: string): void {
    const event = parseLine(line);
    if (event === null) return;

    const type = typeof event.type === 'string' ? event.type : '';

    if (type === 'system') {
      const sid = readSessionId(event);
      if (sid !== undefined) this.sessionId = sid;
      return;
    }

    if (type === 'assistant') {
      const text = extractAssistantText(event);
      if (text.length > 0) this.assistantTexts.push(text);
      this.scanToolUseInMessage(event);
      return;
    }

    if (type === 'user') {
      this.scanToolResultInMessage(event);
      return;
    }

    if (type === 'result') {
      const sid = readSessionId(event);
      if (sid !== undefined) this.sessionId = sid;
      if (typeof event.result === 'string' && event.result.length > 0) {
        this.finalResult = event.result;
      }
    }
  }

  private scanToolUseInMessage(event: Record<string, unknown>): void {
    const message = asRecord(event.message);
    if (message === null) return;
    const content = Array.isArray(message.content) ? message.content : [];
    for (const itemRaw of content) {
      const item = asRecord(itemRaw);
      if (item === null || item.type !== 'tool_use') continue;
      const toolId = typeof item.id === 'string' ? item.id : '';
      const toolName = typeof item.name === 'string' ? item.name : '';
      if (toolId.length === 0 || toolName.length === 0) continue;
      if (this.startedToolIds.has(toolId)) continue;
      this.startedToolIds.add(toolId);
      const input = asRecord(item.input);
      const arg = toolArgSummary(toolName, input);
      const filePath =
        input !== null && typeof input.file_path === 'string' ? input.file_path : '';
      this.callbacks.onToolStarted?.({
        id: toolId,
        name: toolName,
        arg,
        filePath,
        kind: toolKindFromName(toolName),
      });
    }
  }

  private scanToolResultInMessage(event: Record<string, unknown>): void {
    const message = asRecord(event.message);
    if (message === null) return;
    const content = Array.isArray(message.content) ? message.content : [];
    for (const itemRaw of content) {
      const item = asRecord(itemRaw);
      if (item === null || item.type !== 'tool_result') continue;
      const toolUseId = typeof item.tool_use_id === 'string' ? item.tool_use_id : '';
      if (toolUseId.length === 0) continue;
      if (!this.startedToolIds.has(toolUseId) || this.endedToolIds.has(toolUseId)) continue;
      this.endedToolIds.add(toolUseId);
      this.callbacks.onToolEnded?.(toolUseId);
    }
  }
}

export function parseClaudeStreamJson(stdout: string): string {
  const parser = new ClaudeStreamParser();
  parser.push(stdout);
  return parser.flush();
}
