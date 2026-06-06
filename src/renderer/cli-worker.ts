/**
 * Agent worker driver — bridges task_dispatch to agent execution.
 *
 * Two paths:
 *   1. CLI agents (platform `cli:*`) → spawn via Electron IPC `runCli()`
 *   2. API agents (platform `claude-code`/`codex`/`hermes`/`openclaw`
 *      + apiKey) → route through AgentAdapter.sendMessage()
 */

import type { OrchestrationEngine } from '../orchestration';
import type { MessageBus } from '../message-bus';
import {
  createExecutionService,
  executionToSwarmMessage,
  localCliRuntimeId,
  type ExecutionService,
} from '../runtime';
import type {
  AgentConfig,
  AgentName,
  Artifact,
  ExecutionId,
  SwarmMessage,
  TaskId,
} from '../shared/types';
import { runCli, type CliAgentId } from './cli-bridge';
import { parseClaudeStreamJson } from './lib/claude-stream-parser';
import type { AgentAdapter, AgentInput } from '../adapters/types';
import { createClaudeCodeAdapter } from '../adapters/impl/claude-code';
import { createCodexAdapter } from '../adapters/impl/codex';
import { createHermesAdapter } from '../adapters/impl/hermes';
import { createOpenClawAdapter } from '../adapters/impl/openclaw';

interface TaskDispatchPayload {
  readonly taskId: TaskId;
  readonly goal: string;
  readonly input: unknown;
}

interface AgentEntry {
  readonly config: AgentConfig;
  readonly cliId?: CliAgentId;
}

export function startCliWorkerDriver(
  bus: MessageBus,
  engine: OrchestrationEngine,
  agents: readonly AgentConfig[],
): () => void {
  const agentMap = new Map<AgentName, AgentEntry>();
  for (const cfg of agents) {
    if (cfg.platform.startsWith('cli:')) {
      agentMap.set(cfg.name, { config: cfg, cliId: cfg.platform.slice(4) as CliAgentId });
    } else if (cfg.api.apiKey.trim().length > 0) {
      agentMap.set(cfg.name, { config: cfg });
    }
  }

  const agentByExecution = new Map<ExecutionId, AgentName>();
  const executionService: ExecutionService = createExecutionService({
    emit: (payload) => {
      const sender = agentByExecution.get(payload.executionId) ?? '@worker';
      bus.publish(executionToSwarmMessage({ sender, sessionId: payload.sessionId, payload, timestamp: Date.now() }));
    },
  });

  const handler = (msg: SwarmMessage): void => {
    if (msg.kind !== 'task_dispatch') return;
    const entry = agentMap.get(msg.receiver);
    if (!entry) return;
    const payload = msg.payload as Partial<TaskDispatchPayload> | undefined;
    if (!payload || typeof payload.taskId !== 'string' || typeof payload.goal !== 'string') return;
    void executeOne({ engine, executionService, agentByExecution, taskId: payload.taskId, goal: payload.goal, sessionId: msg.sessionId, agentName: msg.receiver, entry });
  };
  return bus.subscribe({ kind: 'task_dispatch' }, handler);
}

// ---------------------------------------------------------------------------
// Execute
// ---------------------------------------------------------------------------

interface ExecOpts {
  readonly engine: OrchestrationEngine;
  readonly executionService: ExecutionService;
  readonly agentByExecution: Map<ExecutionId, AgentName>;
  readonly taskId: TaskId;
  readonly goal: string;
  readonly sessionId: string;
  readonly agentName: AgentName;
  readonly entry: AgentEntry;
}

async function executeOne(opts: ExecOpts): Promise<void> {
  const { engine, executionService, agentByExecution, taskId, goal, sessionId, entry, agentName } = opts;
  const { config, cliId } = entry;
  const runtimeId = localCliRuntimeId('local', cliId ?? config.platform);
  const handle = executionService.enqueue({ runtimeId, taskId, sessionId });
  agentByExecution.set(handle.id, agentName);

  try {
    executionService.claim(handle.id);
    try { engine.startTask(taskId); } catch (e) {
      console.warn('[worker] startTask failed', e);
      executionService.fail(handle.id, e instanceof Error ? e.message : String(e));
      return;
    }
    executionService.start(handle.id);

    if (cliId !== undefined) {
      await execCli(opts, handle, cliId, config);
    } else {
      await execApi(opts, handle, config);
    }
  } finally {
    agentByExecution.delete(handle.id);
  }
}

// ---------------------------------------------------------------------------
// CLI path
// ---------------------------------------------------------------------------

async function execCli(
  opts: ExecOpts, handle: { id: ExecutionId }, cliId: CliAgentId, config: AgentConfig,
): Promise<void> {
  const { engine, executionService, taskId, goal, sessionId } = opts;
  let logBuf = ''; let stdoutBuf = ''; let off = 0;
  try {
    const r = await runCli({
      id: cliId, prompt: goal,
      model: config.api.model.length > 0 ? config.api.model : undefined,
      systemPrompt: config.persona.systemPrompt.length > 0 ? config.persona.systemPrompt : undefined,
      sessionId,
      onChunk: (kind, text) => {
        logBuf += `[${kind}] ${text}`;
        if (kind === 'stdout') stdoutBuf += text;
        executionService.progress(handle.id, { stream: kind, text, offset: off });
        off += text.length;
      },
    });
    if (r.exitCode !== 0) {
      const m = `CLI exit ${r.exitCode}: ${r.stderr.slice(0, 400)}`;
      executionService.fail(handle.id, m); engine.failTask(taskId, m); return;
    }
    executionService.complete(handle.id);
    const raw = stdoutBuf.trim();
    const content = cliId === 'claude' ? parseClaudeStreamJson(raw) : raw;
    engine.submitArtifact(taskId, { content: content || raw, log: logBuf, tokensUsed: est(content || raw) });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    executionService.fail(handle.id, m);
    try { engine.failTask(taskId, m); } catch {}
  }
}

// ---------------------------------------------------------------------------
// API path (AgentAdapter)
// ---------------------------------------------------------------------------

async function execApi(
  opts: ExecOpts, handle: { id: ExecutionId }, config: AgentConfig,
): Promise<void> {
  const { engine, executionService, taskId, goal, sessionId } = opts;
  const adapter = buildAdapter(config);
  if (!adapter) {
    const m = `No adapter for platform ${config.platform}`;
    executionService.fail(handle.id, m); engine.failTask(taskId, m); return;
  }

  const input: AgentInput = {
    sessionId, taskId, prompt: goal,
    context: config.persona.systemPrompt.length > 0
      ? [{ kind: 'system', text: config.persona.systemPrompt }] : [],
  };

  let logBuf = ''; let off = 0;
  try {
    await adapter.sendMessage(input);
    const parts: string[] = [];
    for await (const out of adapter.receiveResponse()) {
      if (out.kind === 'text_delta') {
        parts.push(out.text);
        logBuf += `[stdout] ${out.text}`;
        executionService.progress(handle.id, { stream: 'stdout', text: out.text, offset: off });
        off += out.text.length;
      }
    }
    executionService.complete(handle.id);
    const content = parts.join('').trim();
    engine.submitArtifact(taskId, { content: content || '（无输出）', log: logBuf, tokensUsed: est(content) });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    executionService.fail(handle.id, m);
    try { engine.failTask(taskId, m); } catch {}
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildAdapter(agent: AgentConfig): AgentAdapter | undefined {
  const key = agent.api.apiKey.trim();
  if (!key) return undefined;
  const c = { apiKey: key, model: agent.api.model || undefined, baseUrl: agent.api.baseUrl || undefined };
  switch (agent.platform) {
    case 'claude-code': return createClaudeCodeAdapter(c);
    case 'codex': return createCodexAdapter(c);
    case 'hermes': return createHermesAdapter(c);
    case 'openclaw': return createOpenClawAdapter(c);
    default: return undefined;
  }
}

function est(s: string): number { return s.length === 0 ? 0 : Math.max(1, Math.round(s.length / 4)); }
