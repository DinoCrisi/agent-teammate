/**
 * Daemon entry point — boots the headless Agent Daemon from a Node.js process.
 * Compiled to dist/main/daemon-entry.js. Invoked via scripts/daemon.cjs.
 */

import { createAgentDaemon } from '../daemon/agent-daemon';
import type { AgentConfig } from '../shared/types';
import type { CoordinatorPort } from '../orchestration/ports';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { detectCli } from '../renderer/cli-bridge';
import { buildClaudeCodeCoordinator } from '../renderer/coordinator-claude';
import { buildAdapterCoordinator } from '../renderer/coordinator-adapter';
import { createClaudeCodeAdapter } from '../adapters/impl/claude-code';
import { createCodexAdapter } from '../adapters/impl/codex';
import { createHermesAdapter } from '../adapters/impl/hermes';
import { createOpenClawAdapter } from '../adapters/impl/openclaw';

const DEFAULT_CONFIG_PATH = resolve(homedir(), '.asf', 'agent-config.json');
const DEFAULT_DB_PATH = resolve(homedir(), '.asf', 'daemon.db');

async function loadConfigs(): Promise<AgentConfig[]> {
  const configPath = process.env['ASF_CONFIG_PATH'] ?? DEFAULT_CONFIG_PATH;
  try {
    const raw = await readFile(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      console.error(`[daemon] Invalid config at ${configPath}: expected array`);
      return [];
    }
    return parsed as AgentConfig[];
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ENOENT') {
      console.warn(`[daemon] No config at ${configPath}. Run the Electron app first to create agent configs.`);
    } else {
      console.error(`[daemon] Config load failed:`, err);
    }
    return [];
  }
}

async function resolveCoordinator(configs: AgentConfig[]): Promise<CoordinatorPort | undefined> {
  const cliAgents = configs.filter((a) => a.platform.startsWith('cli:'));
  const workerPorts = cliAgents.map((a) => ({
    agentId: a.id, agentName: a.name, persona: a.persona,
  }));
  if (workerPorts.length === 0) return undefined;

  // 1. Designated coordinator agent.
  const designated = configs.find((a) => a.isCoordinator);
  if (designated) {
    const adapter = buildAdapterForAgent(designated);
    if (adapter) return buildAdapterCoordinator({ adapter, workers: workerPorts });
  }

  // 2. Claude CLI on PATH.
  try {
    const clis = await detectCli();
    const claude = clis.find((c) => c.id === 'claude' && c.available);
    if (claude) return buildClaudeCodeCoordinator({ workers: workerPorts });
  } catch { /* fall through */ }

  // 3. Any agent with an API key.
  for (const agent of configs) {
    const adapter = buildAdapterForAgent(agent);
    if (adapter) return buildAdapterCoordinator({ adapter, workers: workerPorts });
  }

  return undefined;
}

function buildAdapterForAgent(agent: AgentConfig) {
  const key = agent.api.apiKey.trim();
  if (key.length === 0) return undefined;
  const cfg = {
    apiKey: key,
    model: agent.api.model.length > 0 ? agent.api.model : undefined,
    baseUrl: agent.api.baseUrl.length > 0 ? agent.api.baseUrl : undefined,
  };
  switch (agent.platform) {
    case 'claude-code': return createClaudeCodeAdapter(cfg);
    case 'codex': return createCodexAdapter(cfg);
    case 'hermes': return createHermesAdapter(cfg);
    case 'openclaw': return createOpenClawAdapter(cfg);
    default:
      if (agent.platform.startsWith('cli:')) {
        const cliId = agent.platform.slice(4);
        if (cliId === 'claude' || cliId === 'claude-code') return createClaudeCodeAdapter(cfg);
        if (cliId === 'codex' || cliId === 'opencode') return createCodexAdapter(cfg);
        if (cliId === 'hermes') return createHermesAdapter(cfg);
        // Default: OpenAI-compatible (Groq, DeepSeek, Ollama, etc.)
        return createCodexAdapter(cfg);
      }
      return undefined;
  }
}

async function main(): Promise<void> {
  console.log('[daemon] Starting Agent Swarm Daemon…');

  const configs = await loadConfigs();
  const coordinator = await resolveCoordinator(configs);
  console.log(coordinator ? '[daemon] Real LLM coordinator active.' : '[daemon] Stub coordinator (no LLM).');

  const dbPath = process.env['ASF_DB_PATH'] ?? DEFAULT_DB_PATH;
  const daemon = await createAgentDaemon({
    configs, dbPath, coordinator,
    tickMs: configs.length > 0 ? 5000 : 30000,
  });

  console.log(`[daemon] Ready. DB: ${dbPath}. Agents: ${configs.map((a) => a.name).join(', ') || '(none)'}. Ctrl+C to stop.`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    console.log('\n[daemon] Shutting down…');
    await daemon.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
