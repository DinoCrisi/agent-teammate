/**
 * Headless Agent Daemon — boots the orchestration engine, scheduler,
 * and CLI worker driver without a UI. Usable from a standalone Node.js
 * script or embedded in the Electron main process.
 *
 *   const daemon = await createAgentDaemon({ configs, dbPath: 'asf.db' });
 *   await daemon.stop();  // graceful shutdown
 */

import { createMessageBus } from '../message-bus';
import { createOrchestrationEngine, type OrchestrationEngine } from '../orchestration';
import type { CoordinatorPort, SkillIndexPort, WorkerPort, WorkerRegistryPort } from '../orchestration/ports';
import type { MessageBus } from '../message-bus';
import type { AgentConfig, AgentName, Artifact } from '../shared/types';
import type { PersistenceStore } from '../persistence';
import { createSqlJsPersistenceStore } from '../persistence/sqljs-store';
import { wireScheduler } from '../renderer/scheduler-wiring';
import type { SchedulerHandle } from '../scheduler';
import { startCliWorkerDriver } from '../renderer/cli-worker';
import { isCliBridgeAvailable } from '../renderer/cli-bridge';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface AgentDaemonConfig {
  readonly configs: readonly AgentConfig[];
  readonly dbPath?: string;
  readonly tickMs?: number;
  readonly coordinator?: CoordinatorPort;
  readonly skillIndex?: SkillIndexPort;
}

export interface AgentDaemonHandle {
  readonly engine: OrchestrationEngine;
  readonly bus: MessageBus;
  readonly store: PersistenceStore;
  stop(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export async function createAgentDaemon(cfg: AgentDaemonConfig): Promise<AgentDaemonHandle> {
  const { configs, dbPath, coordinator, skillIndex } = cfg;

  // Persistence
  const store: PersistenceStore = await createSqlJsPersistenceStore({ dbPath });

  // Bus
  const bus = createMessageBus();

  // Workers
  const execAgents = configs.filter(
    (a) => a.platform.startsWith('cli:') || a.api.apiKey.trim().length > 0,
  );
  const workerPorts: WorkerPort[] = execAgents.map((a) => ({
    agentId: a.id, agentName: a.name, persona: a.persona,
  }));
  const workers: WorkerRegistryPort = {
    list: () => workerPorts,
    findByName: (name: AgentName) => workerPorts.find((w) => w.agentName === name),
    findById: (id: string) => workerPorts.find((w) => w.agentId === id),
  };
  for (const a of execAgents) bus.registerAgent(a.name);

  // Coordinator
  const resolvedCoordinator: CoordinatorPort = coordinator ?? stubCoordinator(workerPorts);
  const resolvedSkillIndex: SkillIndexPort = skillIndex ?? emptySkillIndex();

  // Engine
  const engine = createOrchestrationEngine({
    bus, coordinator: resolvedCoordinator, workers, skillIndex: resolvedSkillIndex,
  });

  // Subsystems
  const hasBridge = isCliBridgeAvailable();
  const disposeCli = hasBridge
    ? startCliWorkerDriver(bus, engine, execAgents)
    : (() => {}); // headless: no Electron IPC, CLI workers can't run
  if (!hasBridge && execAgents.length > 0) {
    console.log('[daemon] Running headless — CLI agents registered but execution requires Electron shell.');
  }
  const disposeAuto = subscribeAutoProgression(bus, engine);
  const disposePersist = subscribePersistenceSync(bus, engine, store);

  const agentNames: AgentName[] = ['@coordinator', ...configs.map((a) => a.name)];
  const scheduler: SchedulerHandle = wireScheduler({ store, engine, agents: agentNames });

  return {
    engine, bus, store,
    async stop() {
      scheduler.stop();
      disposeAuto();
      disposeCli();
      disposePersist();
      for (const a of execAgents) bus.unregisterAgent(a.name);
    },
  };
}

// ---------------------------------------------------------------------------
// Auto-progression
// ---------------------------------------------------------------------------

function subscribeAutoProgression(bus: MessageBus, engine: OrchestrationEngine): () => void {
  const off1 = bus.subscribe({ kind: 'status' }, (msg) => {
    const p = msg.payload as { event?: string; sessionId?: string } | undefined;
    if (p?.event !== 'session_created') return;
    const sid = p.sessionId;
    if (typeof sid !== 'string') return;
    void (async () => {
      try { await engine.decomposeSession(sid); engine.dispatch(sid); }
      catch (e) { console.warn('[daemon] auto-decompose failed', e); }
    })();
  });
  const off2 = bus.subscribe({ kind: 'artifact_submit' }, (msg) => {
    const p = msg.payload as { taskId?: string } | undefined;
    const tid = p?.taskId;
    if (typeof tid !== 'string') return;
    void (async () => {
      try {
        const sess = await engine.reviewTask(tid);
        if (sess.tasks.length > 0 && sess.tasks.every((t) => t.status === 'approved')) {
          await engine.finalize(sess.id);
        }
      } catch (e) { console.warn('[daemon] auto-review failed', e); }
    })();
  });
  return () => { off1(); off2(); };
}

// ---------------------------------------------------------------------------
// Persistence sync
// ---------------------------------------------------------------------------

function subscribePersistenceSync(bus: MessageBus, engine: OrchestrationEngine, store: PersistenceStore): () => void {
  const off = bus.subscribe({ kind: 'status' }, (msg) => {
    const p = msg.payload as { event?: string; sessionId?: string; taskId?: string } | undefined;
    if (!p?.sessionId || typeof p.sessionId !== 'string') return;
    const evt = p.event;
    if (
      evt === 'task_created' || evt === 'task_submitted' ||
      evt === 'task_approved' || evt === 'task_failed' || evt === 'session_delivered'
    ) {
      void (async () => {
        try {
          const session = engine.getSession(p.sessionId!);
          if (session !== undefined) await store.saveSession(session);
        } catch (e) { console.warn('[daemon] persistence sync failed', e); }
      })();
    }
  });
  return off;
}

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

function stubCoordinator(workers: readonly WorkerPort[]): CoordinatorPort {
  return {
    async selectSkills() { return { selectedSkillIds: [] }; },
    async decompose(req) {
      if (workers.length === 0) return { tasks: [] };
      return { tasks: [{ goal: req.userRequest, input: null, suggestedAgent: workers[0]!.agentName }] };
    },
    async review() { return { kind: 'approved' }; },
    async finalize(session) {
      const parts: string[] = [];
      for (const t of session.tasks) {
        if (t.artifact) parts.push(artifactText(t.artifact));
      }
      return { sessionId: session.id, summary: parts.join('\n\n') || '（无产物）', artifacts: session.tasks.map((t) => t.artifact).filter((a): a is Artifact => a !== undefined), deliveredAt: Date.now() };
    },
  };
}

function artifactText(a: Artifact): string {
  if (typeof a.content === 'string') return a.content;
  try { return JSON.stringify(a.content); } catch { return String(a.content); }
}

function emptySkillIndex(): SkillIndexPort {
  return { list() { return []; }, async loadBody() { throw new Error('no skills'); } };
}
