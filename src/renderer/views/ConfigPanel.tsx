/**
 * `<ConfigPanel>` — Persona / API / Skill / Plugin configuration UI.
 *
 * Validates: Requirements 6.1, 6.2, 6.5
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { Plus, ChevronDown, X, MessageCircle } from 'lucide-react';
import { SchemaValidationError, type ConfigStore } from '../../configuration';
import type { AgentConfig } from '../../shared/types';
import {
  detectCli,
  isCliBridgeAvailable,
  type CliAgentDescriptor,
  type CliAgentId,
} from '../cli-bridge';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Spinner } from '../components/ui/spinner';
import { Textarea } from '../components/ui/textarea';
import { cn } from '../lib/utils';
import { isCliAgent } from '../lib/agent-cli';

export interface ConfigPanelProps {
  readonly store: ConfigStore;
  readonly newAgentFactory?: () => AgentConfig;
  readonly onChatWithAgent?: (config: AgentConfig) => void;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; message: string; path?: string };

export function ConfigPanel(props: ConfigPanelProps): JSX.Element {
  const { store, newAgentFactory = defaultBlankAgent, onChatWithAgent } = props;

  const [configs, setConfigs] = useState<AgentConfig[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await store.load();
        if (cancelled) return;
        setConfigs(loaded);
        setSelectedIndex(loaded.length > 0 ? 0 : -1);
        setStatus({ kind: 'idle' });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof SchemaValidationError) {
          setStatus({ kind: 'error', message: err.message, path: err.path });
        } else {
          setStatus({
            kind: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
        }
        setConfigs([]);
        setSelectedIndex(-1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const updateAt = useCallback(
    (index: number, transform: (cfg: AgentConfig) => AgentConfig): void => {
      setConfigs((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const next = prev.slice();
        const current = next[index];
        if (current === undefined) return prev;
        next[index] = transform(current);
        return next;
      });
      setStatus({ kind: 'idle' });
    },
    [],
  );

  const handleAdd = useCallback((): void => {
    const blank = newAgentFactory();
    setConfigs((prev) => prev.concat(blank));
    setSelectedIndex(configs.length);
    setStatus({ kind: 'idle' });
  }, [configs.length, newAgentFactory]);

  const handleAddFromCli = useCallback(
    (cli: CliAgentDescriptor): void => {
      const fresh = makeAgentFromCli(cli, newAgentFactory(), configs);
      setConfigs((prev) => prev.concat(fresh));
      setSelectedIndex(configs.length);
      setStatus({ kind: 'idle' });
    },
    [configs, newAgentFactory],
  );

  const handleRemove = useCallback(
    (index: number): void => {
      setConfigs((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const next = prev.slice();
        next.splice(index, 1);
        return next;
      });
      setSelectedIndex((prev) => {
        if (configs.length <= 1) return -1;
        if (prev === index) return Math.max(0, prev - 1);
        if (prev > index) return prev - 1;
        return prev;
      });
      setStatus({ kind: 'idle' });
    },
    [configs.length],
  );

  const handleSave = useCallback(async (): Promise<void> => {
    setStatus({ kind: 'saving' });
    try {
      await store.save(configs);
      setStatus({ kind: 'saved' });
    } catch (err) {
      if (err instanceof SchemaValidationError) {
        setStatus({ kind: 'error', message: err.message, path: err.path });
      } else {
        setStatus({
          kind: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }, [configs, store]);

  const selected = selectedIndex >= 0 ? configs[selectedIndex] : undefined;

  return (
    <section
      data-testid="config-panel"
      aria-label="智能体配置"
      className="flex min-h-[480px] flex-col gap-5"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <StatusPill status={status} />
        </div>
        <div className="flex items-center gap-2">
          <AddAgentMenu onAddBlank={handleAdd} onAddFromCli={handleAddFromCli} />
          <Button
            onClick={() => void handleSave()}
            disabled={status.kind === 'saving' || status.kind === 'loading'}
            data-testid="config-save"
          >
            {status.kind === 'saving' && <Spinner className="mr-1" />}
            保存
          </Button>
        </div>
      </header>

      <div className="grid min-h-[360px] grid-cols-[240px_minmax(0,1fr)] gap-5">
        <AgentList
          configs={configs}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
          onRemove={handleRemove}
          onChatWithAgent={onChatWithAgent}
        />
        <div className="rounded-md border bg-card p-5">
          {selected !== undefined && selectedIndex >= 0 ? (
            <AgentEditor
              key={selected.id || `idx-${selectedIndex}`}
              config={selected}
              onChange={(next) => updateAt(selectedIndex, () => next)}
            />
          ) : (
            <EmptyEditor onAdd={handleAdd} />
          )}
        </div>
      </div>
    </section>
  );
}

interface AgentListProps {
  readonly configs: AgentConfig[];
  readonly selectedIndex: number;
  readonly onSelect: (index: number) => void;
  readonly onRemove: (index: number) => void;
  readonly onChatWithAgent?: (config: AgentConfig) => void;
}

function AgentList(props: AgentListProps): JSX.Element {
  const { configs, selectedIndex, onSelect, onRemove, onChatWithAgent } = props;
  return (
    <nav
      className="rounded-md border bg-card p-1.5"
      aria-label="智能体列表"
    >
      {configs.length === 0 ? (
        <p className="p-4 text-xs text-muted-foreground">尚未配置任何智能体。</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {configs.map((cfg, i) => {
            const active = i === selectedIndex;
            const isCli = cfg.platform.startsWith('cli:');
            return (
              <li key={`${cfg.id}-${i}`} className="flex gap-1">
                <button
                  type="button"
                  onClick={() => onSelect(i)}
                  data-testid={`config-select-${i}`}
                  className={cn(
                    'flex-1 rounded-md border border-transparent px-3 py-2 text-left transition-colors',
                    'hover:bg-accent hover:text-accent-foreground',
                    active && 'border-border bg-accent text-accent-foreground',
                  )}
                >
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium">
                      {cfg.name || '（未命名）'}
                      {cfg.isCoordinator && (
                        <Badge variant="default" className="text-[9px] px-1 py-0">协调者</Badge>
                      )}
                    </span>
                    <span>
                      {isCli ? (
                        <Badge variant="success" className="text-[10px]">
                          {cfg.platform}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          {cfg.platform || '—'}
                        </Badge>
                      )}
                    </span>
                  </div>
                </button>
                {isCli && onChatWithAgent !== undefined && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onChatWithAgent(cfg)}
                    aria-label={`与 ${cfg.name || '智能体'} 聊天`}
                    data-testid={`config-chat-${i}`}
                    className="h-8 w-8 shrink-0"
                    title="直接聊天"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onRemove(i)}
                  aria-label={`删除 ${cfg.name || '智能体'}`}
                  data-testid={`config-remove-${i}`}
                  className="h-8 w-8 shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}

interface AgentEditorProps {
  readonly config: AgentConfig;
  readonly onChange: (next: AgentConfig) => void;
}

function AgentEditor(props: AgentEditorProps): JSX.Element {
  const { config, onChange } = props;

  const setField = <K extends keyof AgentConfig>(key: K, value: AgentConfig[K]): void =>
    onChange({ ...config, [key]: value });
  const setPersonaField = <K extends keyof AgentConfig['persona']>(
    key: K,
    value: AgentConfig['persona'][K],
  ): void => onChange({ ...config, persona: { ...config.persona, [key]: value } });
  const setApiField = <K extends keyof AgentConfig['api']>(
    key: K,
    value: AgentConfig['api'][K],
  ): void => onChange({ ...config, api: { ...config.api, [key]: value } });

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => e.preventDefault()}
      data-testid="config-editor"
    >
      <Section title="身份">
        <Field label="ID">
          <Input
            value={config.id}
            onChange={(e) => setField('id', e.target.value)}
            data-testid="config-field-id"
          />
        </Field>
        <Field label="名称">
          <Input
            value={config.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="@coordinator"
            data-testid="config-field-name"
          />
        </Field>
        <Field label="平台">
          <Input
            value={config.platform}
            onChange={(e) => setField('platform', e.target.value)}
            placeholder="cli:claude | cli:codex | claude-code | ..."
            data-testid="config-field-platform"
          />
        </Field>
      </Section>

      <Section title="角色">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={config.isCoordinator === true}
            onChange={(e) => setField('isCoordinator', e.target.checked ? true : undefined)}
            data-testid="config-field-coordinator"
            className="h-4 w-4 rounded border-border accent-primary"
          />
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] font-medium">协调者 (Coordinator)</span>
            <span className="text-[11px] text-muted-foreground">
              此智能体负责拆解用户请求、分配任务给工作智能体、审查产物
            </span>
          </div>
        </label>
        {config.isCoordinator && (
          <p className="text-[11px] text-muted-foreground mt-1">
            同一时间建议只设一个协调者。协调者需要有可用的 API Key。
          </p>
        )}
      </Section>

      <Section title="人设 Persona">
        <Field label="描述">
          <Input
            value={config.persona.description}
            onChange={(e) => setPersonaField('description', e.target.value)}
            data-testid="config-field-persona-description"
          />
        </Field>
        <Field label="系统提示词">
          <Textarea
            value={config.persona.systemPrompt}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
              setPersonaField('systemPrompt', e.target.value)
            }
            data-testid="config-field-persona-prompt"
          />
        </Field>
        <Field label="标签（用英文逗号分隔）">
          <Input
            value={config.persona.tags.join(', ')}
            onChange={(e) => setPersonaField('tags', splitCsv(e.target.value))}
            data-testid="config-field-persona-tags"
          />
        </Field>
      </Section>

      <Section title="API">
        <Field label="Base URL">
          <Input
            value={config.api.baseUrl}
            onChange={(e) => setApiField('baseUrl', e.target.value)}
            data-testid="config-field-api-baseurl"
          />
        </Field>
        <Field label="API Key">
          <Input
            type="password"
            value={config.api.apiKey}
            onChange={(e) => setApiField('apiKey', e.target.value)}
            data-testid="config-field-api-key"
          />
        </Field>
        <Field label="模型">
          <Input
            value={config.api.model}
            onChange={(e) => setApiField('model', e.target.value)}
            data-testid="config-field-api-model"
          />
        </Field>
      </Section>

      <Section title="Skills（用英文逗号分隔的 ID）">
        <Input
          value={config.skills.join(', ')}
          onChange={(e) => setField('skills', splitCsv(e.target.value))}
          data-testid="config-field-skills"
        />
      </Section>

      <Section title="Plugins（用英文逗号分隔的 ID）">
        <Input
          value={config.plugins.join(', ')}
          onChange={(e) => setField('plugins', splitCsv(e.target.value))}
          data-testid="config-field-plugins"
        />
      </Section>
    </form>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <fieldset className="rounded-md border bg-muted/30 p-4">
      <legend className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        {title}
      </legend>
      <div className="flex flex-col gap-3">{children}</div>
    </fieldset>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function StatusPill({ status }: { status: Status }): JSX.Element | null {
  switch (status.kind) {
    case 'idle':
      return null;
    case 'loading':
      return (
        <Badge variant="outline">
          <Spinner className="mr-1" />
          加载中
        </Badge>
      );
    case 'saving':
      return (
        <Badge variant="outline">
          <Spinner className="mr-1" />
          保存中
        </Badge>
      );
    case 'saved':
      return (
        <Badge variant="success" data-testid="config-saved">
          已保存
        </Badge>
      );
    case 'error':
      return (
        <Badge
          variant="destructive"
          role="alert"
          data-testid="config-error"
          title={status.path !== undefined ? `path: ${status.path}` : undefined}
        >
          {status.message}
        </Badge>
      );
  }
}

function EmptyEditor({ onAdd }: { onAdd: () => void }): JSX.Element {
  return (
    <div
      className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 text-center"
      data-testid="config-empty"
    >
      <div className="flex gap-1.5">
        <span className="h-2 w-2 rounded-full bg-foreground" />
        <span className="h-2 w-2 rounded-full bg-muted-foreground" />
        <span className="h-2 w-2 rounded-full bg-muted-foreground" />
      </div>
      <p className="text-base font-semibold">未选择智能体</p>
      <p className="max-w-[300px] text-xs leading-relaxed text-muted-foreground">
        新建一个智能体，或从「+ 新建」菜单中选择本机已检测到的 CLI 一键接入。
      </p>
      <Button onClick={onAdd}>
        <Plus className="h-3.5 w-3.5" /> 新建智能体
      </Button>
    </div>
  );
}

interface AddAgentMenuProps {
  readonly onAddBlank: () => void;
  readonly onAddFromCli: (cli: CliAgentDescriptor) => void;
}

function AddAgentMenu(props: AddAgentMenuProps): JSX.Element {
  const { onAddBlank, onAddFromCli } = props;
  const [open, setOpen] = useState(false);
  const [clis, setClis] = useState<CliAgentDescriptor[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!isCliBridgeAvailable()) {
      setClis([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const result = await detectCli();
        if (!cancelled) setClis(result);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent): void => {
      const node = containerRef.current;
      if (node !== null && !node.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const present = clis.filter((c) => c.available);

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        onClick={() => setOpen((p) => !p)}
        data-testid="config-add-agent"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Plus className="h-3.5 w-3.5" />
        新建
        <ChevronDown className="h-3 w-3" />
      </Button>
      {open && (
        <div
          role="menu"
          data-testid="config-add-menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 min-w-[260px] rounded-md border bg-popover p-1 shadow-md"
          style={{ animation: 'ui-pop-in 160ms cubic-bezier(0.16,1,0.3,1)' }}
        >
          <MenuItem
            onClick={() => {
              setOpen(false);
              onAddBlank();
            }}
            title="空白智能体"
            subtitle="手动配置 Persona / API"
          />

          <MenuSection>从本机 CLI 接入</MenuSection>

          {!isCliBridgeAvailable() && (
            <div className="px-2.5 py-2 text-xs text-muted-foreground">
              请在 Electron 中运行以使用本机 CLI。
            </div>
          )}
          {loading && (
            <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted-foreground">
              <Spinner /> 检测中…
            </div>
          )}
          {!loading && present.length === 0 && isCliBridgeAvailable() && (
            <div className="px-2.5 py-2 text-xs text-muted-foreground">
              未检测到 CLI（claude / codex / openclaw / hermes …）
            </div>
          )}
          {present.map((cli) => (
            <MenuItem
              key={cli.id}
              onClick={() => {
                setOpen(false);
                onAddFromCli(cli);
              }}
              data-testid={`config-add-cli-${cli.id}`}
              title={
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {cli.name}
                </span>
              }
              subtitle={`${cli.command}${cli.version !== undefined ? ` · ${cli.version.split(/\s+/)[0]}` : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface MenuItemProps {
  readonly title: React.ReactNode;
  readonly subtitle?: string;
  readonly onClick: () => void;
  readonly 'data-testid'?: string;
}

function MenuItem(props: MenuItemProps): JSX.Element {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={props.onClick}
      data-testid={props['data-testid']}
      className="flex w-full flex-col gap-0.5 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <span className="text-[13px] font-medium">{props.title}</span>
      {props.subtitle !== undefined && (
        <span className="text-[11px] text-muted-foreground">{props.subtitle}</span>
      )}
    </button>
  );
}

function MenuSection({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </div>
  );
}

function splitCsv(s: string): string[] {
  return s
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function defaultBlankAgent(): AgentConfig {
  const cryptoLike = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const id =
    typeof cryptoLike?.randomUUID === 'function'
      ? cryptoLike.randomUUID()
      : `agent-${Date.now().toString(36)}`;
  return {
    id,
    name: '',
    platform: '',
    persona: { systemPrompt: '', description: '', tags: [] },
    api: { baseUrl: '', apiKey: '', model: '' },
    skills: [],
    plugins: [],
  };
}

function makeAgentFromCli(
  cli: CliAgentDescriptor,
  blank: AgentConfig,
  existing: readonly AgentConfig[],
): AgentConfig {
  const baseName = defaultAgentNameFor(cli.id);
  return {
    ...blank,
    name: uniqueAgentName(baseName, existing),
    platform: `cli:${cli.id}`,
    persona: {
      ...blank.persona,
      description: `${cli.name}（本机 CLI）`,
      tags: Array.from(new Set([...(blank.persona.tags ?? []), 'cli'])),
    },
    api: { baseUrl: '', apiKey: '', model: defaultModelFor(cli.id) },
  };
}

function uniqueAgentName(base: string, existing: readonly AgentConfig[]): string {
  const taken = new Set(existing.map((c) => c.name).filter((n) => n.length > 0));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function defaultAgentNameFor(id: CliAgentId): string {
  switch (id) {
    case 'claude': return '@claude';
    case 'codex': return '@codex';
    case 'openclaw': return '@openclaw';
    case 'hermes': return '@hermes';
    case 'opencode': return '@opencode';
    case 'gemini': return '@gemini';
    case 'copilot': return '@copilot';
    case 'cursor-agent': return '@cursor';
    case 'kimi': return '@kimi';
    default: return `@${String(id)}`;
  }
}

function defaultModelFor(id: CliAgentId): string {
  switch (id) {
    case 'claude': return 'claude-sonnet-4-5';
    case 'codex': return 'gpt-5';
    case 'gemini': return 'gemini-2.5-pro';
    default: return '';
  }
}
