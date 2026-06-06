/**
 * CLI connection probe for island disconnected state (HermesPet checkConnection port).
 */

import type { BrowserWindow } from 'electron';
import type { ConnectionSnapshot } from '../shared/permission-types';
import { EMPTY_CONNECTION } from '../shared/permission-types';
import { detectCliAgents, type CliAgentId } from './cli-agents';

type WindowGetter = () => BrowserWindow | null;

let broadcast: ((snapshot: ConnectionSnapshot) => void) | null = null;
let getters: readonly WindowGetter[] = [];
let snapshot: ConnectionSnapshot = { ...EMPTY_CONNECTION };
let preferredCliId: CliAgentId = 'claude';

export function setConnectionBroadcaster(fn: (snap: ConnectionSnapshot) => void): void {
  broadcast = fn;
  fn(snapshot);
}

export function setConnectionWindowGetters(gets: readonly WindowGetter[]): void {
  getters = gets;
}

export function getConnectionSnapshot(): ConnectionSnapshot {
  return snapshot;
}

export function setPreferredCliId(id: CliAgentId): void {
  preferredCliId = id;
}

function emit(): void {
  broadcast?.(snapshot);
  for (const get of getters) {
    const win = get();
    if (win === null || win.isDestroyed()) continue;
    win.webContents.send('connection:status', snapshot);
  }
}

export function checkConnection(cliId: CliAgentId = preferredCliId): ConnectionSnapshot {
  const agents = detectCliAgents();
  const target = agents.find((a) => a.id === cliId);
  const fallback = agents.find((a) => a.available);

  if (target?.available === true) {
    snapshot = {
      status: 'connected',
      message: `${target.name} 已就绪`,
      cliId: target.id,
      checkedAt: Date.now(),
    };
  } else if (fallback !== undefined) {
    snapshot = {
      status: 'connected',
      message: `${fallback.name} 已就绪`,
      cliId: fallback.id,
      checkedAt: Date.now(),
    };
  } else {
    snapshot = {
      status: 'disconnected',
      message: '未检测到 CLI — 请安装 Claude Code 或 Codex',
      cliId: cliId,
      checkedAt: Date.now(),
    };
  }
  emit();
  return snapshot;
}
