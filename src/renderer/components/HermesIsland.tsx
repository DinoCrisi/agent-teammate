/**
 * HermesPet-style Dynamic Island — pill only; chat opens in a separate window.
 */

import { useEffect, useMemo, useState } from 'react';
import type { AgentConfig } from '../../shared/types';
import { getCliPoolSnapshot, subscribeCliPool } from '../cli-bridge';
import { useAssistantStore } from '../lib/assistant-bridge';
import {
  formatRuntimeStatusText,
  useAssistantRuntime,
  useRuntimeTick,
} from '../lib/assistant-runtime-bridge';
import { showIslandContextMenu, toggleChatWindow, onCliNotificationClick } from '../lib/desktop-bridge';
import {
  recheckConnection,
  useConnectionStatus,
  usePermissionUi,
} from '../lib/permission-bridge';
import { useResponseSummary } from '../lib/response-summary-bridge';
import { useIslandAutoSize } from '../lib/use-island-auto-size';
import { HermesIslandCardDock } from './hermes/HermesIslandCardDock';
import { HermesIslandPillView } from './hermes/HermesIslandPillView';

export interface HermesIslandProps {
  readonly agentConfigs: readonly AgentConfig[];
}

export function HermesIsland(_props: HermesIslandProps): JSX.Element {
  const { threads, activeSlot } = useAssistantStore();
  const runtime = useAssistantRuntime();
  const permissionUi = usePermissionUi();
  const responseSummary = useResponseSummary();
  const connection = useConnectionStatus();
  const [shutterFlash, setShutterFlash] = useState(false);
  const [transientLabel, setTransientLabel] = useState<string | null>(null);
  useRuntimeTick(runtime.taskActive || runtime.currentTool !== null);
  const activeThread = threads.find((t) => t.slotIndex === activeSlot);
  const [pool, setPool] = useState(getCliPoolSnapshot);

  const rootRef = useIslandAutoSize([
    activeThread?.status,
    activeThread?.messages.length,
    pool.running,
    runtime.currentTool?.id,
    runtime.stepStarted,
    runtime.showDoneFlash,
    permissionUi.permission?.id,
    permissionUi.question?.id,
    responseSummary.summary?.id,
    connection.status,
    transientLabel,
    shutterFlash,
  ]);

  useEffect(() => subscribeCliPool(setPool), []);

  useEffect(() => {
    return onCliNotificationClick(() => {
      toggleChatWindow();
    });
  }, []);

  useEffect(() => {
    const w = globalThis as unknown as {
      asf?: {
        desktop?: {
          onShutterFlash?: (handler: () => void) => () => void;
          onTransientLabel?: (
            handler: (payload: { text: string; durationMs?: number }) => void,
          ) => () => void;
        };
      };
    };
    const desktop = w.asf?.desktop;
    if (desktop === undefined) return;
    const unsubs: Array<() => void> = [];
    if (desktop.onShutterFlash !== undefined) {
      unsubs.push(
        desktop.onShutterFlash(() => {
          setShutterFlash(true);
          window.setTimeout(() => setShutterFlash(false), 280);
        }),
      );
    }
    if (desktop.onTransientLabel !== undefined) {
      unsubs.push(
        desktop.onTransientLabel(({ text, durationMs }) => {
          setTransientLabel(text);
          window.setTimeout(() => setTransientLabel(null), durationMs ?? 2500);
        }),
      );
    }
    return () => {
      for (const u of unsubs) u();
    };
  }, []);

  const streamingCount = useMemo(
    () => threads.filter((t) => t.status === 'streaming').length,
    [threads],
  );

  const pillStatus = useMemo(() => {
    if (connection.status === 'disconnected') {
      return '⚠️ 连接已断开 · 点击重试';
    }
    if (runtime.currentTool !== null || runtime.showDoneFlash || runtime.taskActive) {
      return formatRuntimeStatusText(runtime, '云朵 · 在这呢');
    }
    if (pool.running > 0) return `${pool.running} 路运行中`;
    if (streamingCount > 0) return '思考中…';
    if (activeThread?.status === 'streaming') return '思考中…';
    return '云朵 · 在这呢';
  }, [activeThread?.status, connection.status, pool.running, runtime, streamingCount]);

  const working =
    pool.running > 0 ||
    streamingCount > 0 ||
    activeThread?.status === 'streaming' ||
    runtime.taskActive ||
    runtime.currentTool !== null;

  return (
    <div
      ref={rootRef}
      className={`hermes-island-root flex flex-col items-stretch${shutterFlash ? ' hermes-shutter-flash' : ''}`}
      data-testid="hermes-island"
      onContextMenu={(e) => {
        e.preventDefault();
        showIslandContextMenu();
      }}
    >
      <HermesIslandPillView
        statusText={pillStatus}
        runtime={runtime}
        connectionStatus={connection.status === 'disconnected' ? 'disconnected' : 'connected'}
        working={working}
        poolRunning={pool.running}
        onActivate={() => {
          if (connection.status === 'disconnected') {
            void recheckConnection().then((snap) => {
              if (snap?.status === 'connected') toggleChatWindow();
            });
          } else {
            toggleChatWindow();
          }
        }}
      />
      {transientLabel !== null && (
        <div className="hermes-island-transient-label" data-testid="hermes-island-transient-label">
          {transientLabel}
        </div>
      )}
      <HermesIslandCardDock ui={permissionUi} responseSummary={responseSummary} />
    </div>
  );
}
