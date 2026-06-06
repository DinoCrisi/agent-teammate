/**
 * `<CliStatusBar>` — shows the locally detected agent CLIs at the top
 * of the app shell. Click any chip to open a quick-test dialog.
 */

import { useEffect, useMemo, useState } from 'react';
import { Terminal } from 'lucide-react';
import {
  detectCli,
  isCliBridgeAvailable,
  runCli,
  type CliAgentDescriptor,
  type CliAgentId,
} from '../cli-bridge';
import { ClaudeStreamParser } from '../lib/claude-stream-parser';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Spinner } from './ui/spinner';
import { Textarea } from './ui/textarea';

export function CliStatusBar(props: { readonly compact?: boolean } = {}): JSX.Element {
  const { compact = false } = props;
  const available = isCliBridgeAvailable();
  const [list, setList] = useState<CliAgentDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<CliAgentDescriptor | null>(null);

  useEffect(() => {
    if (!available) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const result = await detectCli();
        if (!cancelled) setList(result);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [available]);

  const present = useMemo(() => list.filter((c) => c.available), [list]);
  const missing = useMemo(() => list.filter((c) => !c.available), [list]);

  return (
    <>
      <div
        className={
          compact
            ? 'asf-shell-chrome flex items-center gap-2 border-b px-4 py-1.5'
            : 'asf-shell-chrome flex items-center gap-3 border-b px-6 py-2.5'
        }
        data-testid="cli-status-bar"
      >
        <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
          本机 CLI
        </span>

        {!available ? (
          <span className="text-xs text-muted-foreground">
            请在 Electron 中运行以启用本地 CLI 接入
          </span>
        ) : loading ? (
          <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner /> 检测中…
          </span>
        ) : present.length === 0 && missing.length === 0 ? (
          <span className="text-xs text-muted-foreground">未检测到 CLI</span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {present.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActive(c)}
                title={c.version ?? c.command}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                <span>{c.name}</span>
                {c.version !== undefined && (
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    {c.version.split(/\s+/)[0]}
                  </span>
                )}
              </button>
            ))}
            {missing.length > 0 && present.length > 0 && (
              <span className="mx-1 h-3 w-px bg-border" />
            )}
            {missing.map((c) => (
              <Badge
                key={c.id}
                variant="outline"
                title={`未在 PATH 中找到 ${c.command}`}
                className="text-muted-foreground"
              >
                {c.name}
              </Badge>
            ))}
          </div>
        )}
      </div>
      {active !== null && (
        <CliQuickTest descriptor={active} onClose={() => setActive(null)} />
      )}
    </>
  );
}

interface QuickTestProps {
  readonly descriptor: CliAgentDescriptor;
  readonly onClose: () => void;
}

function CliQuickTest(props: QuickTestProps): JSX.Element {
  const { descriptor, onClose } = props;
  const [prompt, setPrompt] = useState('你好，自我介绍一下你是谁、能做什么。');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [exitInfo, setExitInfo] = useState<string | null>(null);

  const run = async (): Promise<void> => {
    setRunning(true);
    setOutput('');
    setExitInfo(null);
    const parser = descriptor.id === 'claude' ? new ClaudeStreamParser() : null;
    try {
      const result = await runCli({
        id: descriptor.id,
        prompt,
        onChunk: (kind, text) => {
          if (kind !== 'stdout') return;
          if (parser !== null) {
            setOutput(parser.push(text));
          } else {
            setOutput((prev) => prev + text);
          }
        },
      });
      if (parser !== null) {
        setOutput(parser.flush());
      }
      setExitInfo(`退出码 ${result.exitCode ?? 'null'}`);
    } catch (err) {
      setExitInfo(`错误：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogHeader>
        <DialogTitle>试运行 {descriptor.name}</DialogTitle>
        <DialogDescription>
          命令{' '}
          <code className="rounded-sm border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
            {descriptor.command}
          </code>
          {descriptor.version !== undefined && (
            <>
              {' · '}版本{' '}
              <code className="rounded-sm border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                {descriptor.version.split(/\s+/)[0]}
              </code>
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} />
      <div className="flex items-center gap-3">
        <Button onClick={() => void run()} disabled={running}>
          {running ? (
            <>
              <Spinner className="mr-1" /> 运行中…
            </>
          ) : (
            '发送'
          )}
        </Button>
        {exitInfo !== null && (
          <span className="text-xs text-muted-foreground">{exitInfo}</span>
        )}
      </div>
      <pre className="m-0 max-h-80 min-h-[140px] overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-3 font-mono text-xs leading-relaxed text-foreground">
        {output || '（无输出）'}
      </pre>
    </Dialog>
  );
}
