/**
 * CLI agent runtime running inside the Electron main process.
 *
 * Inspired by multica's daemon (see CLI_AND_DAEMON.md): scan PATH for a
 * known set of agent CLIs, spawn them as child processes when the
 * renderer asks, and stream stdout / stderr back as plain text.
 *
 * The renderer drives this via two IPC channels:
 *   - `cli:detect` → returns the list of detected CLIs
 *     (`{ name, command, version, available }[]`).
 *   - `cli:run` → spawns the CLI for one prompt; the main process
 *     streams `cli:event` IPC messages (`{ requestId, kind, ... }`) back
 *     until the child exits.
 *
 * No long-running daemon is needed — every prompt spawns a fresh short
 * lived child, which matches our orchestration's per-task lifecycle and
 * avoids cross-task state leaks.
 */

import { ipcMain, type IpcMainEvent } from 'electron';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { showTaskCompleteNotification } from './desktop-shell';
import { ClaudeStreamParser } from '../shared/claude-stream-parser';
import { CodexStreamParser } from '../shared/codex-stream-parser';
import {
  onAssistantTaskFinished,
  onAssistantTaskStarted,
  onAssistantToolEnded,
  onAssistantToolStarted,
} from './assistant-runtime';
import { isPermissionUiEnabled } from './hermes-preferences';

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

export interface CliAgentDescriptor {
  /** Stable id used in IPC payloads. */
  readonly id: CliAgentId;
  /** User-facing name. */
  readonly name: string;
  /** Executable name on PATH. */
  readonly command: string;
  /** Version reported by `<command> --version`, if probed. */
  version?: string;
  /** Whether the command was found on PATH. */
  available: boolean;
}

export type CliAgentId =
  | 'claude'
  | 'codex'
  | 'openclaw'
  | 'hermes'
  | 'opencode'
  | 'gemini'
  | 'copilot'
  | 'cursor-agent'
  | 'kimi';

const KNOWN_CLIS: ReadonlyArray<{ id: CliAgentId; name: string; command: string }> = [
  { id: 'claude', name: 'Claude Code', command: 'claude' },
  { id: 'codex', name: 'Codex', command: 'codex' },
  { id: 'openclaw', name: 'OpenClaw', command: 'openclaw' },
  { id: 'hermes', name: 'Hermes', command: 'hermes' },
  { id: 'opencode', name: 'OpenCode', command: 'opencode' },
  { id: 'gemini', name: 'Gemini CLI', command: 'gemini' },
  { id: 'copilot', name: 'GitHub Copilot CLI', command: 'copilot' },
  { id: 'cursor-agent', name: 'Cursor Agent', command: 'cursor-agent' },
  { id: 'kimi', name: 'Kimi', command: 'kimi' },
];

function whichSync(command: string): string | null {
  const isWin = process.platform === 'win32';
  const exts = isWin
    ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')
    : [''];
  const PATH = process.env.PATH ?? '';
  const sep = isWin ? ';' : ':';
  for (const dir of PATH.split(sep)) {
    if (dir === '') continue;
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function probeVersion(command: string): string | undefined {
  try {
    const r = spawnSync(command, ['--version'], {
      encoding: 'utf-8',
      timeout: 3000,
      shell: process.platform === 'win32', // .cmd shims need the shell on Windows
      windowsHide: true,
    });
    if (r.status === 0) {
      const out = (r.stdout || r.stderr || '').trim();
      return out.length > 0 ? out.split('\n')[0]?.trim() : undefined;
    }
  } catch {
    // ignore — treated as "no version".
  }
  return undefined;
}

export function detectCliAgents(): CliAgentDescriptor[] {
  return KNOWN_CLIS.map((c) => {
    const found = whichSync(c.command);
    if (found === null) {
      return { id: c.id, name: c.name, command: c.command, available: false };
    }
    return {
      id: c.id,
      name: c.name,
      command: c.command,
      available: true,
      version: probeVersion(c.command),
    };
  });
}

// ---------------------------------------------------------------------------
// Per-platform argv builders, mirroring multica/server/pkg/agent/*
// ---------------------------------------------------------------------------

interface BuildArgsOpts {
  readonly prompt: string;
  readonly model?: string;
  readonly systemPrompt?: string;
  readonly sessionId?: string;
  readonly addDirs?: readonly string[];
}

function buildClaudeArgs(opts: BuildArgsOpts): { argv: string[]; stdin: string | null } {
  // Claude Code stream-json mode — multica/server/pkg/agent/claude.go
  const permissionUi = isPermissionUiEnabled();
  const argv = [
    '-p',
    '--output-format', 'stream-json',
    '--input-format', 'stream-json',
    '--verbose',
    '--permission-mode', permissionUi ? 'acceptEdits' : 'bypassPermissions',
  ];
  if (!permissionUi) {
    argv.push('--disallowedTools', 'AskUserQuestion');
  }
  if (opts.model !== undefined && opts.model.length > 0) argv.push('--model', opts.model);
  if (opts.systemPrompt !== undefined && opts.systemPrompt.length > 0) {
    argv.push('--append-system-prompt', opts.systemPrompt);
  }
  if (opts.sessionId !== undefined && opts.sessionId.length > 0) {
    argv.push('--resume', opts.sessionId);
  }
  if (opts.addDirs !== undefined) {
    for (const dir of opts.addDirs) {
      if (dir.length > 0) argv.push('--add-dir', dir);
    }
  }
  const stdinPayload =
    JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'text', text: opts.prompt }],
      },
    }) + '\n';
  return { argv, stdin: stdinPayload };
}

function buildOpenclawArgs(opts: BuildArgsOpts): { argv: string[]; stdin: string | null } {
  // multica/server/pkg/agent/openclaw.go — `openclaw agent --local --json --message ...`
  const sessionId = opts.sessionId ?? `asf-${Date.now()}`;
  const argv = ['agent', '--local', '--json', '--session-id', sessionId];
  if (opts.model !== undefined && opts.model.length > 0) argv.push('--agent', opts.model);
  const fullPrompt =
    opts.systemPrompt !== undefined && opts.systemPrompt.length > 0
      ? `${opts.systemPrompt}\n\n${opts.prompt}`
      : opts.prompt;
  argv.push('--message', fullPrompt);
  return { argv, stdin: null };
}

function buildCodexArgs(opts: BuildArgsOpts): { argv: string[]; stdin: string | null } {
  // Codex 0.100+ uses an app-server — but for one-shot prompts the simpler
  // path is `codex exec` / `codex --` with the prompt on stdin. Multica
  // uses app-server stdio mode for long-lived sessions; we stay in the
  // simpler one-shot flavour here. Falls back to passing the prompt as
  // a positional argument if exec is not available.
  const argv = ['exec', '--json'];
  if (opts.model !== undefined && opts.model.length > 0) argv.push('-m', opts.model);
  argv.push(opts.prompt);
  return { argv, stdin: null };
}

function buildHermesArgs(opts: BuildArgsOpts): { argv: string[]; stdin: string | null } {
  // Hermes ACP — multica/server/pkg/agent/hermes.go. ACP is a stateful
  // protocol; for our one-shot adapter we use the simpler "-p" form
  // shared by most ACP CLIs (prompt on argv, single-shot reply on stdout).
  const argv = ['-p', opts.prompt];
  return { argv, stdin: null };
}

function buildGenericArgs(opts: BuildArgsOpts): { argv: string[]; stdin: string | null } {
  // Best-effort default for CLIs we know less well: pass prompt via stdin.
  return { argv: [], stdin: opts.prompt };
}

function buildArgsForCli(
  id: CliAgentId,
  opts: BuildArgsOpts,
): { argv: string[]; stdin: string | null } {
  switch (id) {
    case 'claude':
      return buildClaudeArgs(opts);
    case 'codex':
      return buildCodexArgs(opts);
    case 'openclaw':
      return buildOpenclawArgs(opts);
    case 'hermes':
      return buildHermesArgs(opts);
    default:
      return buildGenericArgs(opts);
  }
}

// ---------------------------------------------------------------------------
// IPC wiring
// ---------------------------------------------------------------------------

interface RunRequest {
  readonly requestId: string;
  readonly id: CliAgentId;
  readonly prompt: string;
  readonly model?: string;
  readonly systemPrompt?: string;
  readonly sessionId?: string;
  readonly addDirs?: readonly string[];
}

interface QueuedRun {
  readonly event: IpcMainEvent;
  readonly request: RunRequest;
}

/** HermesPet-style parallel cap — avoid spawning too many CLIs at once. */
export const MAX_CONCURRENT_CLI_STREAMS = 2;

const running = new Map<string, ChildProcess>();
const runStdout = new Map<string, string>();
const claudeParsers = new Map<string, ClaudeStreamParser>();
const codexParsers = new Map<string, CodexStreamParser>();
const queue: QueuedRun[] = [];

function activeStreamCount(): number {
  return running.size;
}

function pumpQueue(): void {
  while (activeStreamCount() < MAX_CONCURRENT_CLI_STREAMS && queue.length > 0) {
    const next = queue.shift();
    if (next === undefined) break;
    spawnCliRun(next.event, next.request);
  }
}

function spawnCliRun(event: IpcMainEvent, request: RunRequest): void {
  const { requestId, id, prompt } = request;
  const descriptor = KNOWN_CLIS.find((c) => c.id === id);
  if (descriptor === undefined) {
    event.sender.send('cli:event', {
      requestId,
      kind: 'error',
      message: `unknown CLI id: ${id}`,
    });
    pumpQueue();
    return;
  }

  const found = whichSync(descriptor.command);
  if (found === null) {
    event.sender.send('cli:event', {
      requestId,
      kind: 'error',
      message: `${descriptor.command} not found on PATH`,
    });
    pumpQueue();
    return;
  }

  event.sender.send('cli:event', {
    requestId,
    kind: 'started',
    maxConcurrent: MAX_CONCURRENT_CLI_STREAMS,
  });

  const { argv, stdin } = buildArgsForCli(id, {
    prompt,
    model: request.model,
    systemPrompt: request.systemPrompt,
    sessionId: request.sessionId,
    addDirs: request.addDirs,
  });

  let child: ChildProcess;
  try {
    child = spawn(descriptor.command, argv, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      windowsHide: true,
    });
  } catch (err) {
    event.sender.send('cli:event', {
      requestId,
      kind: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
    pumpQueue();
    return;
  }
  running.set(requestId, child);
  runStdout.set(requestId, '');

  onAssistantTaskStarted(requestId);

  const toolCallbacks = {
    onToolStarted: (tool: import('../shared/assistant-runtime-types').ToolStartedPayload) =>
      onAssistantToolStarted(requestId, tool),
    onToolEnded: (toolId: string) => onAssistantToolEnded(requestId, toolId),
  };

  const claudeParser = id === 'claude' ? new ClaudeStreamParser(toolCallbacks) : null;
  if (claudeParser !== null) claudeParsers.set(requestId, claudeParser);

  const codexParser = id === 'codex' ? new CodexStreamParser(toolCallbacks) : null;
  if (codexParser !== null) codexParsers.set(requestId, codexParser);

  if (stdin !== null) {
    child.stdin?.write(stdin);
    child.stdin?.end();
  }

  child.stdout?.setEncoding('utf-8');
  child.stderr?.setEncoding('utf-8');

  child.stdout?.on('data', (chunk: string) => {
    runStdout.set(requestId, (runStdout.get(requestId) ?? '') + chunk);
    claudeParsers.get(requestId)?.push(chunk);
    codexParsers.get(requestId)?.push(chunk);
    event.sender.send('cli:event', { requestId, kind: 'stdout', text: chunk });
  });
  child.stderr?.on('data', (chunk: string) => {
    event.sender.send('cli:event', { requestId, kind: 'stderr', text: chunk });
  });
  child.on('error', (err) => {
    event.sender.send('cli:event', {
      requestId,
      kind: 'error',
      message: err.message,
    });
  });
  child.on('exit', (code, signal) => {
    running.delete(requestId);
    const claudeParser = claudeParsers.get(requestId);
    claudeParser?.flush();
    const resolvedSessionId =
      id === 'claude' && claudeParser !== undefined
        ? claudeParser.resolveSessionId(request.sessionId, code !== 0)
        : request.sessionId;
    claudeParsers.delete(requestId);
    codexParsers.get(requestId)?.flush();
    codexParsers.delete(requestId);
    const stdout = runStdout.get(requestId) ?? '';
    runStdout.delete(requestId);
    const success = code === 0;
    onAssistantTaskFinished(requestId, success);
    const summary = stdout.replace(/\s+/g, ' ').trim();
    showTaskCompleteNotification({
      requestId,
      cliId: id,
      cliName: descriptor.name,
      success,
      summary,
    });
    event.sender.send('cli:event', {
      requestId,
      kind: 'exit',
      code: code ?? null,
      signal: signal ?? null,
      sessionId: resolvedSessionId,
    });
    pumpQueue();
  });
}

function enqueueOrRun(event: IpcMainEvent, request: RunRequest): void {
  if (activeStreamCount() >= MAX_CONCURRENT_CLI_STREAMS) {
    queue.push({ event, request });
    event.sender.send('cli:event', {
      requestId: request.requestId,
      kind: 'queued',
      position: queue.length,
      maxConcurrent: MAX_CONCURRENT_CLI_STREAMS,
    });
    return;
  }
  spawnCliRun(event, request);
}

export function registerCliAgentIpc(): void {
  ipcMain.handle('cli:detect', () => detectCliAgents());

  ipcMain.on('cli:run', (event: IpcMainEvent, request: RunRequest) => {
    const { requestId, id, prompt } = request;
    if (typeof requestId !== 'string' || typeof prompt !== 'string') {
      event.sender.send('cli:event', {
        requestId,
        kind: 'error',
        message: 'invalid run request',
      });
      return;
    }

    if (KNOWN_CLIS.find((c) => c.id === id) === undefined) {
      event.sender.send('cli:event', {
        requestId,
        kind: 'error',
        message: `unknown CLI id: ${id}`,
      });
      return;
    }

    enqueueOrRun(event, request);
  });

  ipcMain.on('cli:cancel', (_event, requestId: string) => {
    const child = running.get(requestId);
    if (child !== undefined) {
      try {
        child.kill();
      } catch {
        // best-effort
      }
      running.delete(requestId);
      runStdout.delete(requestId);
      claudeParsers.delete(requestId);
      codexParsers.delete(requestId);
      onAssistantTaskFinished(requestId, false);
      pumpQueue();
    }
    const idx = queue.findIndex((q) => q.request.requestId === requestId);
    if (idx >= 0) queue.splice(idx, 1);
  });
}
