/**
 * Renderer-side helper for the `window.asf.cli` IPC surface defined in
 * `src/main/preload.ts`. Provides typed `detect`, `run`, and event
 * subscription, plus a small in-memory request map so callers get a
 * Promise that resolves with stdout text + exit code.
 */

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

export interface CliAgentDescriptor {
  id: CliAgentId;
  name: string;
  command: string;
  available: boolean;
  version?: string;
}

export interface CliRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  sessionId?: string;
}

export interface CliRunRequest {
  id: CliAgentId;
  prompt: string;
  model?: string;
  systemPrompt?: string;
  sessionId?: string;
  addDirs?: readonly string[];
  /** Per-chunk callback (e.g. for streaming UI updates). */
  onChunk?: (kind: 'stdout' | 'stderr', text: string) => void;
  /** Called with the IPC request id before the run is queued. */
  onRequestId?: (requestId: string) => void;
}

export interface CliPoolSnapshot {
  running: number;
  queued: number;
  maxConcurrent: number;
}

interface AsfBridge {
  cli: {
    detect(): Promise<CliAgentDescriptor[]>;
    run(req: {
      requestId: string;
      id: CliAgentId;
      prompt: string;
      model?: string;
      systemPrompt?: string;
      sessionId?: string;
      addDirs?: readonly string[];
    }): void;
    cancel(requestId: string): void;
    onEvent(
      handler: (
        ev:
          | { requestId: string; kind: 'stdout'; text: string }
          | { requestId: string; kind: 'stderr'; text: string }
          | {
              requestId: string;
              kind: 'exit';
              code: number | null;
              signal: string | null;
              sessionId?: string;
            }
          | { requestId: string; kind: 'error'; message: string }
          | { requestId: string; kind: 'queued'; position: number; maxConcurrent: number }
          | { requestId: string; kind: 'started'; maxConcurrent: number },
      ) => void,
    ): () => void;
  };
}

function bridge(): AsfBridge | null {
  const w = globalThis as unknown as { asf?: AsfBridge };
  return w.asf ?? null;
}

export function isCliBridgeAvailable(): boolean {
  return bridge() !== null;
}

let cliDetectCache: { at: number; data: Awaited<ReturnType<typeof detectCliRaw>> } | null = null;
const CLI_DETECT_TTL_MS = 30_000;

async function detectCliRaw(): Promise<CliAgentDescriptor[]> {
  const b = bridge();
  if (b === null) return [];
  return b.cli.detect();
}

export async function detectCli(): Promise<CliAgentDescriptor[]> {
  if (cliDetectCache !== null && Date.now() - cliDetectCache.at < CLI_DETECT_TTL_MS) {
    return cliDetectCache.data;
  }
  const data = await detectCliRaw();
  cliDetectCache = { at: Date.now(), data };
  return data;
}

let nextId = 1;
const pending = new Map<
  string,
  {
    resolve: (r: CliRunResult) => void;
    reject: (e: Error) => void;
    stdout: string;
    stderr: string;
    sessionId?: string;
    onChunk?: (kind: 'stdout' | 'stderr', text: string) => void;
  }
>();
let unsubscribe: (() => void) | null = null;

let poolRunning = 0;
let poolQueued = 0;
let poolMax = 2;
const poolListeners = new Set<(snap: CliPoolSnapshot) => void>();

function emitPool(): void {
  const snap = getCliPoolSnapshot();
  for (const l of poolListeners) l(snap);
}

export function getCliPoolSnapshot(): CliPoolSnapshot {
  return { running: poolRunning, queued: poolQueued, maxConcurrent: poolMax };
}

export function subscribeCliPool(handler: (snap: CliPoolSnapshot) => void): () => void {
  ensureSubscribed();
  poolListeners.add(handler);
  handler(getCliPoolSnapshot());
  return () => {
    poolListeners.delete(handler);
  };
}

function ensureSubscribed(): void {
  const b = bridge();
  if (b === null) return;
  if (unsubscribe !== null) return;
  unsubscribe = b.cli.onEvent((ev) => {
    if (ev.kind === 'queued') {
      poolQueued = Math.max(poolQueued, ev.position);
      poolMax = ev.maxConcurrent;
      emitPool();
    } else if (ev.kind === 'started') {
      poolRunning += 1;
      poolQueued = Math.max(0, poolQueued - 1);
      poolMax = ev.maxConcurrent;
      emitPool();
    }

    const entry = pending.get(ev.requestId);
    if (entry === undefined) {
      if (ev.kind === 'exit') {
        poolRunning = Math.max(0, poolRunning - 1);
        emitPool();
      }
      return;
    }
    if (ev.kind === 'stdout') {
      entry.stdout += ev.text;
      entry.onChunk?.('stdout', ev.text);
    } else if (ev.kind === 'stderr') {
      entry.stderr += ev.text;
      entry.onChunk?.('stderr', ev.text);
    } else if (ev.kind === 'exit') {
      if (ev.sessionId !== undefined && ev.sessionId.length > 0) {
        entry.sessionId = ev.sessionId;
      }
      pending.delete(ev.requestId);
      poolRunning = Math.max(0, poolRunning - 1);
      emitPool();
      entry.resolve({
        stdout: entry.stdout,
        stderr: entry.stderr,
        exitCode: ev.code,
        sessionId: entry.sessionId,
      });
    } else if (ev.kind === 'error') {
      pending.delete(ev.requestId);
      poolRunning = Math.max(0, poolRunning - 1);
      emitPool();
      entry.reject(new Error(ev.message));
    }
  });
}

export function runCli(request: CliRunRequest): Promise<CliRunResult> {
  const b = bridge();
  if (b === null) {
    return Promise.reject(new Error('CLI bridge not available (running outside Electron?)'));
  }
  ensureSubscribed();
  const requestId = `cli-${nextId++}-${Date.now().toString(36)}`;
  request.onRequestId?.(requestId);
  return new Promise<CliRunResult>((resolve, reject) => {
    pending.set(requestId, {
      resolve,
      reject,
      stdout: '',
      stderr: '',
      onChunk: request.onChunk,
    });
    b.cli.run({
      requestId,
      id: request.id,
      prompt: request.prompt,
      model: request.model,
      systemPrompt: request.systemPrompt,
      sessionId: request.sessionId,
      addDirs: request.addDirs,
    });
  });
}
