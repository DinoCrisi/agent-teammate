/**
 * Inject / remove HermesPet permission hooks in Claude & Codex global configs.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const START_MARKER = '# === HermesPet permission hook (auto-managed) ===';
const END_MARKER = '# === HermesPet end ===';

function homePath(...parts: string[]): string {
  return path.join(os.homedir(), ...parts);
}

export function installClaudeHook(port: number): void {
  const filePath = homePath('.claude', 'settings.json');
  let settings: Record<string, unknown> = {};
  try {
    if (fs.existsSync(filePath)) {
      settings = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
    }
  } catch {
    settings = {};
  }

  const hooks =
    typeof settings.hooks === 'object' && settings.hooks !== null && !Array.isArray(settings.hooks)
      ? (settings.hooks as Record<string, unknown>)
      : {};
  const preTool = Array.isArray(hooks.PreToolUse)
    ? (hooks.PreToolUse as Array<Record<string, unknown>>)
    : [];

  const filtered = preTool.filter((entry) => {
    const inner = Array.isArray(entry.hooks) ? entry.hooks : [];
    return !inner.some((h) => typeof h === 'object' && h !== null && (h as Record<string, unknown>).hermespet === true);
  });

  filtered.unshift({
    matcher: '.*',
    hooks: [
      {
        type: 'http',
        url: `http://127.0.0.1:${port}/permission-hook`,
        timeout: 86400,
        hermespet: true,
      },
    ],
  });

  hooks.PreToolUse = filtered;
  settings.hooks = hooks;

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf-8');
}

export function uninstallClaudeHook(): void {
  const filePath = homePath('.claude', 'settings.json');
  if (!fs.existsSync(filePath)) return;
  try {
    const settings = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
    const hooks =
      typeof settings.hooks === 'object' && settings.hooks !== null && !Array.isArray(settings.hooks)
        ? (settings.hooks as Record<string, unknown>)
        : {};
    const preTool = Array.isArray(hooks.PreToolUse)
      ? (hooks.PreToolUse as Array<Record<string, unknown>>)
      : [];
    const filtered = preTool.filter((entry) => {
      const inner = Array.isArray(entry.hooks) ? entry.hooks : [];
      return !inner.some((h) => typeof h === 'object' && h !== null && (h as Record<string, unknown>).hermespet === true);
    });
    if (filtered.length === 0) delete hooks.PreToolUse;
    else hooks.PreToolUse = filtered;
    if (Object.keys(hooks).length === 0) delete settings.hooks;
    else settings.hooks = hooks;
    fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf-8');
  } catch {
    /* best-effort */
  }
}

export function installCodexHook(port: number): void {
  const configDir = homePath('.codex');
  const scriptPath = path.join(configDir, 'hermespet-permission-hook.sh');
  const configPath = path.join(configDir, 'config.toml');

  fs.mkdirSync(configDir, { recursive: true });

  const isWin = process.platform === 'win32';
  const script = isWin
    ? `@echo off\r\nset PAYLOAD=\r\ncurl -s -m 86400 -X POST -H "Content-Type: application/json" -d "%PAYLOAD%" http://127.0.0.1:${port}/permission-hook\r\n`
    : `#!/bin/bash
# HermesPet permission hook bridge (Codex)
PAYLOAD=$(cat)
curl -s -m 86400 -X POST -H 'Content-Type: application/json' \\
     -d "$PAYLOAD" "http://127.0.0.1:${port}/permission-hook"
`;
  fs.writeFileSync(scriptPath, script, 'utf-8');
  if (!isWin) fs.chmodSync(scriptPath, 0o755);

  let existing = '';
  if (fs.existsSync(configPath)) {
    existing = fs.readFileSync(configPath, 'utf-8');
  }

  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);
  if (startIdx >= 0 && endIdx > startIdx) {
    existing = existing.slice(0, startIdx) + existing.slice(endIdx + END_MARKER.length);
  }

  const commandPath = isWin ? scriptPath.replace(/\\/g, '/') : scriptPath;
  const block = `

${START_MARKER}
[[hooks.PermissionRequest]]
matcher = ".*"

[[hooks.PermissionRequest.hooks]]
type = "command"
command = "${commandPath}"
timeout = 86400
${END_MARKER}

`;
  fs.writeFileSync(configPath, existing + block, 'utf-8');
}

export function uninstallCodexHook(): void {
  const configPath = homePath('.codex', 'config.toml');
  if (!fs.existsSync(configPath)) return;
  try {
    let existing = fs.readFileSync(configPath, 'utf-8');
    const startIdx = existing.indexOf(START_MARKER);
    const endIdx = existing.indexOf(END_MARKER);
    if (startIdx >= 0 && endIdx > startIdx) {
      existing = existing.slice(0, startIdx) + existing.slice(endIdx + END_MARKER.length);
      fs.writeFileSync(configPath, existing, 'utf-8');
    }
  } catch {
    /* best-effort */
  }
}
