/**
 * Runtimes settings view — lists local CLI runtimes (Multica-style).
 *
 * Validates: Requirements 12.1, 12.2
 */

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Server } from 'lucide-react';
import type { RuntimeDescriptor } from '../../shared/types';
import { isRuntimeBridgeAvailable, listRuntimes, refreshRuntimes } from '../runtime-bridge';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Spinner } from '../components/ui/spinner';

const STATUS_VARIANT: Record<
  RuntimeDescriptor['status'],
  'success' | 'secondary' | 'warning' | 'destructive'
> = {
  online: 'success',
  offline: 'secondary',
  busy: 'warning',
  disconnected: 'destructive',
};

export function RuntimesView(): JSX.Element {
  const [list, setList] = useState<readonly RuntimeDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh: boolean): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = refresh ? await refreshRuntimes() : await listRuntimes();
      setList(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setList([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isRuntimeBridgeAvailable()) {
      setLoading(false);
      setError('Runtime bridge unavailable (not running in Electron).');
      return;
    }
    void load(false);
  }, [load]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="runtimes-view">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Runtimes</h2>
          <p className="text-sm text-muted-foreground">
            本机可执行 agent CLI 的运行时槽位（Multica 模型）。
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load(true)}
          disabled={loading || !isRuntimeBridgeAvailable()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </Button>
      </div>

      {loading && (
        <Card className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Spinner className="h-4 w-4" />
          正在探测 PATH 上的 CLI…
        </Card>
      )}

      {error !== null && !loading && (
        <Card className="border-destructive/40 p-4 text-sm text-destructive">{error}</Card>
      )}

      {!loading && error === null && list.length === 0 && (
        <Card className="flex flex-col items-center gap-2 border-dashed p-10 text-center text-sm text-muted-foreground">
          <Server className="h-6 w-6" />
          未检测到 agent CLI。请安装 Claude Code、Codex 等并确保在 PATH 中。
        </Card>
      )}

      {!loading && list.length > 0 && (
        <div className="divide-y divide-border overflow-hidden border border-border">
          {list.map((rt) => (
            <div
              key={rt.id}
              className="flex items-start gap-3 px-4 py-3 text-sm"
              data-testid={`runtime-row-${rt.platformKey}`}
            >
              <Server className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{rt.label}</span>
                  <Badge variant={STATUS_VARIANT[rt.status]} className="text-[10px]">
                    {rt.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {rt.platformKey}
                  {rt.version !== undefined ? ` · ${rt.version}` : ''}
                  {' · '}
                  {rt.hostId}
                </p>
                {rt.capabilities.length > 0 && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {rt.capabilities.join(', ')}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
