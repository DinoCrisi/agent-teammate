/**
 * Renderer bridge for OpenCode gateway status.
 */

import { useEffect, useState } from 'react';

export interface OpenCodeGatewayState {
  readonly ready: boolean;
  readonly port: number | null;
  readonly baseUrl: string | null;
  readonly lastError: string | null;
  readonly version: string | null;
}

const EMPTY: OpenCodeGatewayState = {
  ready: false,
  port: null,
  baseUrl: null,
  lastError: null,
  version: null,
};

interface OpenCodeBridge {
  getState(): Promise<OpenCodeGatewayState>;
  start(): Promise<OpenCodeGatewayState>;
  stop(): Promise<OpenCodeGatewayState>;
  restart(): Promise<OpenCodeGatewayState>;
}

function bridge(): OpenCodeBridge | null {
  const w = globalThis as unknown as { asf?: { opencode?: OpenCodeBridge } };
  return w.asf?.opencode ?? null;
}

export function useOpenCodeGateway(): OpenCodeGatewayState {
  const [state, setState] = useState<OpenCodeGatewayState>(EMPTY);
  useEffect(() => {
    const b = bridge();
    if (b === null) return;
    let cancelled = false;
    void b.getState().then((snap) => {
      if (!cancelled) setState(snap);
    });
    const timer = window.setInterval(() => {
      void b.getState().then((snap) => {
        if (!cancelled) setState(snap);
      });
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  return state;
}

export async function restartOpenCodeGateway(): Promise<OpenCodeGatewayState | null> {
  const b = bridge();
  if (b === null) return null;
  return b.restart();
}
