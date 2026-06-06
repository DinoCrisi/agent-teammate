/**
 * Main-process runtime service + IPC.
 *
 * Probes local CLIs and exposes them as {@link RuntimeDescriptor}s
 * through the in-memory registry.
 */

import { ipcMain } from 'electron';
import {
  createRuntimeRegistry,
  mapCliToRuntime,
  type RuntimeRegistry,
} from '../runtime';
import { detectCliAgents, type CliAgentDescriptor } from './cli-agents';

const LOCAL_HOST_ID = 'local';

let registry: RuntimeRegistry = createRuntimeRegistry();

export function getRuntimeRegistry(): RuntimeRegistry {
  return registry;
}

export function refreshLocalRuntimes(): void {
  const clis = detectCliAgents();
  registry.clear();
  for (const cli of clis) {
    registry.upsert(cliToRuntime(cli));
  }
}

function cliToRuntime(cli: CliAgentDescriptor) {
  return mapCliToRuntime({
    hostId: LOCAL_HOST_ID,
    platformKey: cli.id,
    label: cli.name,
    available: cli.available,
    version: cli.version,
    capabilities: ['prompt', 'stream'],
  });
}

export function registerRuntimeIpc(): void {
  ipcMain.handle('runtime:list', () => {
    refreshLocalRuntimes();
    return registry.list();
  });

  ipcMain.handle('runtime:refresh', () => {
    refreshLocalRuntimes();
    return registry.list();
  });
}
