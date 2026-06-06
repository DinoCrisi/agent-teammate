/**
 * OpenCode `serve` lifecycle — HermesPet OpenCodeServerManager port.
 */

import { app } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { detectCliAgents } from './cli-agents';

export interface OpenCodeServerState {
  readonly ready: boolean;
  readonly port: number | null;
  readonly baseUrl: string | null;
  readonly lastError: string | null;
  readonly version: string | null;
}

let processRef: ChildProcess | null = null;
let port: number | null = null;
let password: string | null = null;
let ready = false;
let lastError: string | null = null;
let version: string | null = null;
let sseAbort: AbortController | null = null;

function configDir(): string {
  const dir = path.join(app.getPath('userData'), 'opencode-global');
  fs.mkdirSync(dir, { recursive: true });
  const configPath = path.join(dir, 'opencode.json');
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify({ $schema: 'https://opencode.ai/config.json' }, null, 2));
  }
  return dir;
}

function loadPassword(): string {
  const p = path.join(app.getPath('userData'), 'opencode-server-password.txt');
  try {
    const existing = fs.readFileSync(p, 'utf8').trim();
    if (existing.length > 0) return existing;
  } catch {
    /* generate */
  }
  const generated = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(p, generated, 'utf8');
  return generated;
}

function authHeader(): string | null {
  if (password === null) return null;
  return `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;
}

export function getOpenCodeServerState(): OpenCodeServerState {
  return {
    ready,
    port,
    baseUrl: port !== null ? `http://127.0.0.1:${port}` : null,
    lastError,
    version,
  };
}

async function healthCheck(targetPort: number, pwd: string): Promise<boolean> {
  const auth = `Basic ${Buffer.from(`opencode:${pwd}`).toString('base64')}`;
  try {
    const res = await fetch(`http://127.0.0.1:${targetPort}/global/health`, {
      headers: { Authorization: auth },
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { healthy?: boolean; version?: string };
    version = typeof body.version === 'string' ? body.version : null;
    return body.healthy === true;
  } catch {
    return false;
  }
}

function parseListeningPort(text: string): number | null {
  const m = text.match(/listening on https?:\/\/127\.0\.0\.1:(\d+)/i)
    ?? text.match(/127\.0\.0\.1:(\d+)/);
  if (m === null) return null;
  const n = Number.parseInt(m[1] ?? '', 10);
  return Number.isFinite(n) ? n : null;
}

export async function startOpenCodeServer(): Promise<OpenCodeServerState> {
  if (ready && port !== null) return getOpenCodeServerState();

  const agents = detectCliAgents();
  const opencode = agents.find((a) => a.id === 'opencode' && a.available);
  if (opencode === undefined) {
    lastError = '未检测到 opencode CLI';
    ready = false;
    return getOpenCodeServerState();
  }

  stopOpenCodeServer();
  password = loadPassword();
  const cwd = configDir();

  return new Promise<OpenCodeServerState>((resolve) => {
    let stdoutBuf = '';
    let resolved = false;

    const child: ChildProcess = spawn(
      opencode.command,
      ['serve', '--port', '0', '--hostname', '127.0.0.1'],
      {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
        windowsHide: true,
        env: { ...process.env, OPENCODE_SERVER_PASSWORD: password ?? '' },
      },
    );
    processRef = child;

    const finish = async (detectedPort: number | null, err?: string): Promise<void> => {
      if (resolved) return;
      resolved = true;
      if (detectedPort === null || password === null) {
        lastError = err ?? '无法解析 opencode 端口';
        ready = false;
        resolve(getOpenCodeServerState());
        return;
      }
      const ok = await healthCheck(detectedPort, password);
      if (!ok) {
        lastError = 'opencode health check 失败';
        ready = false;
        resolve(getOpenCodeServerState());
        return;
      }
      port = detectedPort;
      ready = true;
      lastError = null;
      const { startOpenCodeEventStream } = await import('./opencode-events');
      startOpenCodeEventStream();
      resolve(getOpenCodeServerState());
    };

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdoutBuf += chunk;
      const detected = parseListeningPort(stdoutBuf);
      if (detected !== null) void finish(detected);
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      stdoutBuf += chunk;
      const detected = parseListeningPort(stdoutBuf);
      if (detected !== null) void finish(detected);
    });
    child.on('error', (err) => {
      lastError = err.message;
      void finish(null, err.message);
    });
    child.on('exit', (code) => {
      ready = false;
      port = null;
      if (!resolved) void finish(null, `opencode serve 退出 code=${code ?? 'null'}`);
    });

    setTimeout(() => {
      if (!resolved) void finish(parseListeningPort(stdoutBuf), 'opencode 启动超时');
    }, 15000);
  });
}

export function stopOpenCodeServer(): void {
  sseAbort?.abort();
  sseAbort = null;
  if (processRef !== null && !processRef.killed) {
    processRef.kill();
  }
  processRef = null;
  ready = false;
  port = null;
  version = null;
}

export function getOpenCodeAuthHeader(): string | null {
  return authHeader();
}

export function getOpenCodeBaseUrl(): string | null {
  return port !== null ? `http://127.0.0.1:${port}` : null;
}

export function setOpenCodeSseAbort(controller: AbortController | null): void {
  sseAbort?.abort();
  sseAbort = controller;
}
