/**
 * Renderer entry point.
 *
 * Boots a React shell that:
 *
 *   - Owns a single in-process {@link createMessageBus}.
 *   - Loads the persisted agent list via {@link createConfigStore}, then
 *     calls {@link wireSwarm} to build a fresh orchestration engine,
 *     register CLI workers, and turn on auto-progression. Whenever the
 *     ConfigPanel saves a new agent list, the previous wiring is
 *     disposed and a new engine is built from the latest config.
 *   - Renders {@link App} with the live engine, bus, and store.
 *
 * The store is wrapped so that a successful `save()` re-emits the new
 * agent list to a subscriber inside `Root`. We do this with a small
 * EventTarget-like dispatcher rather than by reaching into ConfigStore
 * itself, keeping the configuration module unaware of the renderer.
 *
 * Validates: Requirements 1.1, 6.1, 6.2, 8.1, 11.1
 */

import {
  StrictMode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/globals.css';
import './styles/motion.css';
import { createMessageBus, type MessageBus } from '../message-bus';
import {
  createConfigStore,
  type ConfigStore,
  type FileSystemPort,
} from '../configuration';
import type { AgentConfig, AgentName } from '../shared/types';
import { wireSwarm, resolveCoordinator, type WiredSwarm } from './wiring';
import { createRendererPersistenceStore } from './persistence-bridge';
import { createCatalogSkillIndex } from './lib/skill-index-catalog';
import { startSkillDistillSync } from './lib/skill-distill-wiring';
import { agentConfigFingerprint } from './lib/agent-config-fingerprint';
import { isIslandShell, isChatShell, isQuickAskShell, isPinShell, readPinShellId } from './lib/shell-mode';
import { applyAppModeSurface } from './lib/app-mode';
import { HermesIsland } from './components/HermesIsland';
import { HermesChatWindow } from './components/HermesChatWindow';
import { HermesQuickAskOverlay } from './components/HermesQuickAskOverlay';
import { HermesPinWindow } from './components/hermes/HermesPinWindow';
import {
  hydrateEngineFromStore,
  startPersistenceSync,
  type PersistenceSyncHandle,
} from './persistence-sync';
import { wireScheduler } from './scheduler-wiring';
import type { SchedulerHandle } from '../scheduler';
import type { PersistenceStore } from '../persistence/browser';

const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

// ---------------------------------------------------------------------------
// Root: long-lived collaborators + react state for the live agent list
// ---------------------------------------------------------------------------

function Root(): JSX.Element {
  if (isIslandShell()) {
    return <IslandShellRoot />;
  }
  if (isChatShell()) {
    return <ChatShellRoot />;
  }
  if (isQuickAskShell()) {
    return <QuickAskShellRoot />;
  }
  if (isPinShell()) {
    return <PinShellRoot />;
  }

  // Bus and store are stable for the lifetime of the renderer.
  const busRef = useRef<MessageBus | null>(null);
  if (busRef.current === null) busRef.current = createMessageBus();
  const bus = busRef.current;

  const storeRef = useRef<ObservableConfigStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createObservableConfigStore({
      filePath: 'asf-agent-config.json',
      fs: createBrowserFsPort(),
    });
  }
  const observableStore = storeRef.current;

  // Live agent list — initially empty, then populated via load() and
  // refreshed on every successful save().
  const [agents, setAgents] = useState<readonly AgentConfig[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const initial = await observableStore.store.load();
        if (!cancelled) setAgents(initial);
      } catch {
        // Schema validation failures and similar issues are surfaced by
        // the config panel; here we just start from an empty list so
        // the rest of the app still mounts.
        if (!cancelled) setAgents([]);
      }
    })();
    const unsub = observableStore.onSaved((list) => setAgents(list));
    return () => {
      cancelled = true;
      unsub();
    };
  }, [observableStore]);

  const persistenceStoreRef = useRef<PersistenceStore | null>(null);
  if (persistenceStoreRef.current === null) {
    persistenceStoreRef.current = createRendererPersistenceStore();
  }
  const persistenceStore = persistenceStoreRef.current;

  // Re-wire orchestration whenever the agent list changes.
  const [wired, setWired] = useState<WiredSwarm | null>(null);
  const [rewiring, setRewiring] = useState(false);
  const [persistenceReady, setPersistenceReady] = useState(false);
  const syncRef = useRef<PersistenceSyncHandle | null>(null);
  const schedulerRef = useRef<SchedulerHandle | null>(null);
  const distillRef = useRef<(() => void) | null>(null);
  const wiredRef = useRef<WiredSwarm | null>(null);
  const agentsFingerprintRef = useRef<string>('');

  useEffect(() => {
    const fingerprint = agentConfigFingerprint(agents);
    if (fingerprint === agentsFingerprintRef.current && wiredRef.current !== null) {
      return;
    }
    agentsFingerprintRef.current = fingerprint;

    let cancelled = false;
    const hadEngine = wiredRef.current !== null;
    if (hadEngine) setRewiring(true);

    void (async () => {
      const coordinator = await resolveCoordinator(agents);
      if (cancelled) return;
      const skillIndex = createCatalogSkillIndex();
      const next = wireSwarm({ bus, agents, coordinator, skillIndex });
      await hydrateEngineFromStore(next.engine, persistenceStore);
      if (cancelled) {
        next.dispose();
        return;
      }

      distillRef.current?.();
      distillRef.current = startSkillDistillSync({
        bus,
        getSession: (id) => next.engine.getSession(id),
      });
      syncRef.current?.dispose();
      syncRef.current = startPersistenceSync({
        bus,
        engine: next.engine,
        store: persistenceStore,
      });
      schedulerRef.current?.stop();
      const agentNames: AgentName[] = agents.map((a) => a.name);
      schedulerRef.current = wireScheduler({
        store: persistenceStore,
        engine: next.engine,
        agents: agentNames,
      });

      wiredRef.current?.dispose();
      wiredRef.current = next;
      setWired(next);
      setPersistenceReady(true);
      setRewiring(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [bus, agents, persistenceStore]);

  const visibleAgents = useMemo<readonly AgentName[]>(() => {
    const seen = new Set<AgentName>();
    for (const a of agents) seen.add(a.name);
    if (seen.size === 0) seen.add('@coordinator');
    return [...seen];
  }, [agents]);

  if (wired === null || !persistenceReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        正在初始化…
      </div>
    );
  }

  return (
    <App
      engine={wired.engine}
      bus={bus}
      configStore={observableStore.store}
      agents={visibleAgents}
      agentConfigs={agents}
      persistenceStore={persistenceStore}
      rewiring={rewiring}
    />
  );
}

function IslandShellRoot(): JSX.Element {
  const storeRef = useRef<ObservableConfigStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createObservableConfigStore({
      filePath: 'asf-agent-config.json',
      fs: createBrowserFsPort(),
    });
  }
  const observableStore = storeRef.current;
  const [agents, setAgents] = useState<readonly AgentConfig[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const initial = await observableStore.store.load();
        if (!cancelled) setAgents(initial);
      } catch {
        if (!cancelled) setAgents([]);
      }
    })();
    const unsub = observableStore.onSaved((list) => setAgents(list));
    return () => {
      cancelled = true;
      unsub();
    };
  }, [observableStore]);

  useEffect(() => {
    applyAppModeSurface('assistant', 'island');
    document.documentElement.classList.add('asf-island-shell');
    return () => {
      document.documentElement.classList.remove('asf-island-shell');
    };
  }, []);

  return (
    <div className="min-h-0 bg-transparent">
      <HermesIsland agentConfigs={agents} />
    </div>
  );
}

function ChatShellRoot(): JSX.Element {
  const storeRef = useRef<ObservableConfigStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createObservableConfigStore({
      filePath: 'asf-agent-config.json',
      fs: createBrowserFsPort(),
    });
  }
  const observableStore = storeRef.current;
  const [agents, setAgents] = useState<readonly AgentConfig[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const initial = await observableStore.store.load();
        if (!cancelled) setAgents(initial);
      } catch {
        if (!cancelled) setAgents([]);
      }
    })();
    const unsub = observableStore.onSaved((list) => setAgents(list));
    return () => {
      cancelled = true;
      unsub();
    };
  }, [observableStore]);

  useEffect(() => {
    applyAppModeSurface('assistant', 'chat');
    document.documentElement.classList.add('asf-chat-shell');
    return () => {
      document.documentElement.classList.remove('asf-chat-shell');
    };
  }, []);

  return (
    <div className="flex h-screen min-h-0 flex-col bg-transparent">
      <HermesChatWindow agentConfigs={agents} />
    </div>
  );
}

function QuickAskShellRoot(): JSX.Element {
  const storeRef = useRef<ObservableConfigStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = createObservableConfigStore({
      filePath: 'asf-agent-config.json',
      fs: createBrowserFsPort(),
    });
  }
  const observableStore = storeRef.current;
  const [agents, setAgents] = useState<readonly AgentConfig[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const initial = await observableStore.store.load();
        if (!cancelled) setAgents(initial);
      } catch {
        if (!cancelled) setAgents([]);
      }
    })();
    const unsub = observableStore.onSaved((list) => setAgents(list));
    return () => {
      cancelled = true;
      unsub();
    };
  }, [observableStore]);

  useEffect(() => {
    applyAppModeSurface('assistant', 'quick-ask');
    document.documentElement.classList.add('asf-quick-ask-shell');
    return () => {
      document.documentElement.classList.remove('asf-quick-ask-shell');
    };
  }, []);

  return (
    <div className="flex h-screen min-h-0 flex-col bg-transparent">
      <HermesQuickAskOverlay agentConfigs={agents} />
    </div>
  );
}

function PinShellRoot(): JSX.Element {
  const pinId = readPinShellId();

  useEffect(() => {
    applyAppModeSurface('assistant', 'pin');
    document.documentElement.classList.add('asf-pin-shell');
    return () => {
      document.documentElement.classList.remove('asf-pin-shell');
    };
  }, []);

  if (pinId === null || pinId.length === 0) {
    return (
      <div className="flex h-screen items-center justify-center text-xs text-muted-foreground">
        Pin 无效
      </div>
    );
  }

  return (
    <div className="flex h-screen min-h-0 flex-col bg-transparent p-1">
      <HermesPinWindow pinId={pinId} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Observable config store: emits the new list after a successful save()
// ---------------------------------------------------------------------------

interface ObservableConfigStore {
  readonly store: ConfigStore;
  /** Subscribe to post-save events. Returns an unsubscribe function. */
  onSaved(handler: (configs: readonly AgentConfig[]) => void): () => void;
}

function createObservableConfigStore(options: {
  filePath: string;
  fs: FileSystemPort;
}): ObservableConfigStore {
  const inner = createConfigStore(options);
  const handlers = new Set<(configs: readonly AgentConfig[]) => void>();

  const wrapped: ConfigStore = {
    load: () => inner.load(),
    save: async (configs) => {
      await inner.save(configs);
      // Reload from disk so subscribers get the canonicalised form (the
      // serializer drops unknown keys / normalises ordering).
      const fresh = await inner.load();
      for (const h of [...handlers]) {
        try {
          h(fresh);
        } catch {
          /* swallow subscriber errors */
        }
      }
    },
    serialize: inner.serialize,
    deserialize: inner.deserialize,
  };

  return {
    store: wrapped,
    onSaved(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Filesystem port — `localStorage` in the browser, in-memory elsewhere.
// ---------------------------------------------------------------------------

function createBrowserFsPort(): FileSystemPort {
  const ls =
    typeof globalThis !== 'undefined'
      ? (globalThis as { localStorage?: Storage }).localStorage
      : undefined;
  if (ls === undefined) {
    const memory = new Map<string, string>();
    return {
      async readFile(path: string): Promise<string> {
        const v = memory.get(path);
        if (v === undefined) throw new Error(`file not found: ${path}`);
        return v;
      },
      async writeFile(path: string, contents: string): Promise<void> {
        memory.set(path, contents);
      },
      async exists(path: string): Promise<boolean> {
        return memory.has(path);
      },
    };
  }
  return {
    async readFile(path: string): Promise<string> {
      const v = ls.getItem(path);
      if (v === null) throw new Error(`file not found: ${path}`);
      return v;
    },
    async writeFile(path: string, contents: string): Promise<void> {
      ls.setItem(path, contents);
    },
    async exists(path: string): Promise<boolean> {
      return ls.getItem(path) !== null;
    },
  };
}
