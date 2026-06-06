/**
 * Renderer bridge for permission/question cards and connection status.
 */

import { useEffect, useState } from 'react';
import type {
  ConnectionSnapshot,
  PermissionDecision,
  PermissionUiSnapshot,
  QuestionRequest,
} from '../../shared/permission-types';
import { EMPTY_CONNECTION, EMPTY_PERMISSION_UI } from '../../shared/permission-types';

interface PermissionBridge {
  getState(): Promise<PermissionUiSnapshot>;
  getPrefs(): Promise<{ permissionUiEnabled: boolean; permissionHookPort: number }>;
  setEnabled(enabled: boolean): Promise<PermissionUiSnapshot>;
  decide(requestId: string, decision: PermissionDecision): Promise<PermissionUiSnapshot>;
  answerQuestion(requestId: string, answers: string[][]): Promise<PermissionUiSnapshot>;
  rejectQuestion(requestId: string): Promise<PermissionUiSnapshot>;
  onState(handler: (snap: PermissionUiSnapshot) => void): () => void;
  getConnectionStatus(): Promise<ConnectionSnapshot>;
  checkConnection(cliId?: string): Promise<ConnectionSnapshot>;
  onConnectionStatus(handler: (snap: ConnectionSnapshot) => void): () => void;
}

function bridge(): PermissionBridge | null {
  const w = globalThis as unknown as { asf?: { permission?: PermissionBridge } };
  return w.asf?.permission ?? null;
}

export function usePermissionUi(): PermissionUiSnapshot {
  const [state, setState] = useState<PermissionUiSnapshot>(EMPTY_PERMISSION_UI);
  useEffect(() => {
    const b = bridge();
    if (b === null) return;
    let cancelled = false;
    void b.getState().then((snap) => {
      if (!cancelled) setState(snap);
    });
    const unsub = b.onState(setState);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);
  return state;
}

export function useConnectionStatus(): ConnectionSnapshot {
  const [state, setState] = useState<ConnectionSnapshot>(EMPTY_CONNECTION);
  useEffect(() => {
    const b = bridge();
    if (b === null) return;
    let cancelled = false;
    void b.getConnectionStatus().then((snap) => {
      if (!cancelled) setState(snap);
    });
    const unsub = b.onConnectionStatus(setState);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);
  return state;
}

export async function decidePermission(
  requestId: string,
  decision: PermissionDecision,
): Promise<void> {
  await bridge()?.decide(requestId, decision);
}

export async function answerQuestionCard(
  requestId: string,
  answers: string[][],
): Promise<void> {
  await bridge()?.answerQuestion(requestId, answers);
}

export async function rejectQuestionCard(requestId: string): Promise<void> {
  await bridge()?.rejectQuestion(requestId);
}

export async function setPermissionUiEnabled(enabled: boolean): Promise<void> {
  await bridge()?.setEnabled(enabled);
}

export async function recheckConnection(cliId?: string): Promise<ConnectionSnapshot | null> {
  const b = bridge();
  if (b === null) return null;
  return b.checkConnection(cliId);
}

export type { QuestionRequest };
