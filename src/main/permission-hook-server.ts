/**
 * Local HTTP server for Claude/Codex permission hooks (HermesPet PermissionHookServer port).
 */

import http from 'node:http';
import type { PermissionDecision } from '../shared/permission-types';
import { saveHermesPreferences } from './hermes-preferences';
import {
  buildPermissionRequest,
  showPermissionRequest,
} from './permission-store';
import {
  installClaudeHook,
  installCodexHook,
  uninstallClaudeHook,
  uninstallCodexHook,
} from './permission-hook-installer';

type HookSource = 'claude' | 'codex' | 'unknown';

let server: http.Server | null = null;
let listeningPort = 0;

function detectHookSource(payload: Record<string, unknown>): HookSource {
  const event = typeof payload.hook_event_name === 'string' ? payload.hook_event_name : '';
  if (event === 'PreToolUse') return 'claude';
  if (event === 'PermissionRequest') return 'codex';
  return 'unknown';
}

function hookResponseBody(source: HookSource, decision: PermissionDecision, reason?: string): string {
  if (source === 'claude') {
    const perm = decision === 'reject' ? 'deny' : 'allow';
    const inner: Record<string, unknown> = {
      hookEventName: 'PreToolUse',
      permissionDecision: perm,
    };
    if (reason !== undefined) inner.permissionDecisionReason = reason;
    return JSON.stringify({ hookSpecificOutput: inner });
  }
  if (source === 'codex') {
    const behavior = decision === 'reject' ? 'deny' : 'allow';
    const deci: Record<string, unknown> = { behavior };
    if (reason !== undefined) deci.message = reason;
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision: deci,
      },
    });
  }
  return '{}';
}

function parseJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        const obj = JSON.parse(text) as unknown;
        if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
          resolve(obj as Record<string, unknown>);
          return;
        }
        reject(new Error('bad json'));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function getPermissionHookPort(): number {
  return listeningPort;
}

export async function startPermissionHookServer(): Promise<number> {
  if (server !== null) return listeningPort;

  server = http.createServer((req, res) => {
    void (async () => {
      if (req.method !== 'POST' || req.url !== '/permission-hook') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{}');
        return;
      }
      try {
        const payload = await parseJsonBody(req);
        const source = detectHookSource(payload);
        const request = buildPermissionRequest(payload, source);

        showPermissionRequest(request, (decision, reason) => {
          const body = hookResponseBody(source, decision, reason);
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            Connection: 'close',
          });
          res.end(body);
        });
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end('{"error":"bad json"}');
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server!.on('error', reject);
    server!.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  listeningPort = typeof addr === 'object' && addr !== null ? addr.port : 0;
  saveHermesPreferences({ permissionHookPort: listeningPort });
  installClaudeHook(listeningPort);
  installCodexHook(listeningPort);
  return listeningPort;
}

export function stopPermissionHookServer(): void {
  if (server === null) return;
  server.close();
  server = null;
  listeningPort = 0;
  saveHermesPreferences({ permissionHookPort: 0 });
  uninstallClaudeHook();
  uninstallCodexHook();
}

export async function syncPermissionHookServer(enabled: boolean): Promise<void> {
  if (enabled) {
    await startPermissionHookServer();
  } else {
    stopPermissionHookServer();
  }
}
