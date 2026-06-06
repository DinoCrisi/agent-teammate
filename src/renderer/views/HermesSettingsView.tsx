/**
 * HermesPet-style settings — frosted panel with category sidebar.
 */

import { useEffect, useState } from 'react';
import {
  Bot,
  Keyboard,
  Monitor,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import type { ConfigStore } from '../../configuration';
import { ConfigPanel } from './ConfigPanel';
import { SettingsView } from './SettingsView';
import { setPermissionUiEnabled, usePermissionUi } from '../lib/permission-bridge';
import {
  fetchHermesPrefs,
  saveHermesHotkeys,
  type HermesHotkeyBindings,
} from '../lib/hermes-settings-bridge';
import { restartOpenCodeGateway, useOpenCodeGateway } from '../lib/opencode-bridge';
import { DEFAULT_HERMES_HOTKEYS } from '../../shared/hermes-preferences-types';
import { cn } from '../lib/utils';

type SettingsSection =
  | 'account'
  | 'ai-backend'
  | 'island'
  | 'hotkeys'
  | 'privacy'
  | 'system'
  | 'about';

const SECTIONS: ReadonlyArray<{
  readonly id: SettingsSection;
  readonly label: string;
  readonly icon: typeof User;
}> = [
  { id: 'account', label: '账号', icon: User },
  { id: 'ai-backend', label: 'AI Backend', icon: Bot },
  { id: 'island', label: '灵动岛', icon: Sparkles },
  { id: 'hotkeys', label: '快捷键', icon: Keyboard },
  { id: 'privacy', label: '隐私', icon: Shield },
  { id: 'system', label: '系统', icon: Monitor },
  { id: 'about', label: '关于', icon: Sparkles },
];

export interface HermesSettingsViewProps {
  readonly configStore: ConfigStore;
}

export function HermesSettingsView({ configStore }: HermesSettingsViewProps): JSX.Element {
  const [section, setSection] = useState<SettingsSection>('ai-backend');
  const permissionUi = usePermissionUi();
  const opencode = useOpenCodeGateway();
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [hotkeys, setHotkeys] = useState<HermesHotkeyBindings>({ ...DEFAULT_HERMES_HOTKEYS });
  const [hotkeyBusy, setHotkeyBusy] = useState(false);
  const [gatewayBusy, setGatewayBusy] = useState(false);

  useEffect(() => {
    void fetchHermesPrefs().then((prefs) => {
      if (prefs !== null) setHotkeys(prefs.hotkeys);
    });
  }, []);

  useEffect(() => {
    setPermissionBusy(false);
  }, [permissionUi.permissionUiEnabled]);

  return (
    <div
      className="hermes-pet-window flex h-full min-h-0 flex-col overflow-hidden"
      data-testid="hermes-settings-view"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[200px_1fr]">
        <nav className="flex flex-row gap-1 overflow-x-auto border-b border-white/40 p-2 md:flex-col md:border-b-0 md:border-r md:p-3">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`hermes-settings-nav-${id}`}
              onClick={() => setSection(id)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition-colors',
                section === id
                  ? 'hermes-pet-tab-active font-medium shadow-sm'
                  : 'text-muted-foreground hover:bg-white/40 hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>

        <div className="min-h-0 overflow-y-auto p-4 md:p-5">
          {section === 'ai-backend' && (
            <div data-testid="hermes-settings-ai-backend">
              <h3 className="mb-3 text-sm font-semibold">AI Backend</h3>
              <p className="mb-4 text-xs text-muted-foreground">
                配置蜂群智能体、CLI 引擎与协调者。
              </p>
              <div className="hermes-pet-panel mb-4 p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-medium">OpenCode Gateway</p>
                    <p className="text-[11px] text-muted-foreground">
                      本地 `opencode serve`，用于 SSE 权限/提问卡片
                    </p>
                  </div>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-medium',
                      opencode.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700',
                    )}
                  >
                    {opencode.ready ? '运行中' : '未就绪'}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                  <div>
                    <dt>端口</dt>
                    <dd className="font-mono text-foreground">{opencode.port ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>版本</dt>
                    <dd className="font-mono text-foreground">{opencode.version ?? '—'}</dd>
                  </div>
                </dl>
                {opencode.lastError !== null && opencode.lastError.length > 0 && (
                  <p className="mt-2 text-[11px] text-destructive">{opencode.lastError}</p>
                )}
                <button
                  type="button"
                  className="mt-3 rounded-full border border-white/50 px-3 py-1 text-[11px] hover:bg-white/40 disabled:opacity-50"
                  disabled={gatewayBusy}
                  onClick={() => {
                    setGatewayBusy(true);
                    void restartOpenCodeGateway().finally(() => setGatewayBusy(false));
                  }}
                >
                  重启 Gateway
                </button>
              </div>
              <ConfigPanel store={configStore} />
            </div>
          )}

          {section === 'system' && (
            <div data-testid="hermes-settings-system">
              <h3 className="mb-3 text-sm font-semibold">系统</h3>
              <SettingsView />
            </div>
          )}

          {section === 'hotkeys' && (
            <div data-testid="hermes-settings-hotkeys">
              <h3 className="mb-3 text-sm font-semibold">快捷键</h3>
              <p className="mb-4 text-xs text-muted-foreground">
                使用 Electron 加速器格式，例如 CommandOrControl+Shift+H。
              </p>
              <div className="space-y-3">
                <HotkeyField
                  label="快问浮窗"
                  value={hotkeys.quickAsk}
                  onChange={(v) => setHotkeys((h) => ({ ...h, quickAsk: v }))}
                />
                <HotkeyField
                  label="切换聊天窗口"
                  value={hotkeys.toggleChat}
                  onChange={(v) => setHotkeys((h) => ({ ...h, toggleChat: v }))}
                />
                <HotkeyField
                  label="截图附加"
                  value={hotkeys.screenshot}
                  onChange={(v) => setHotkeys((h) => ({ ...h, screenshot: v }))}
                />
              </div>
              <button
                type="button"
                className="mt-4 rounded-full bg-violet-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                disabled={hotkeyBusy}
                onClick={() => {
                  setHotkeyBusy(true);
                  void saveHermesHotkeys(hotkeys).finally(() => setHotkeyBusy(false));
                }}
              >
                保存快捷键
              </button>
              <p className="mt-4 text-xs text-muted-foreground">
                聊天窗内：<kbd className="rounded bg-white/50 px-1 py-0.5">Ctrl+1…8</kbd> 切换槽位，
                <kbd className="rounded bg-white/50 px-1 py-0.5">Esc</kbd> 关闭。
              </p>
            </div>
          )}

          {section === 'island' && (
            <div data-testid="hermes-settings-island">
              <h3 className="mb-3 text-sm font-semibold">灵动岛</h3>
              <p className="mb-4 text-xs text-muted-foreground">
                个人助手在顶部灵动岛运行。开启权限 UI 后，Claude/Codex 工具调用会弹出 Allow/Deny 卡片。
              </p>
              <label className="hermes-pet-panel flex cursor-pointer items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-[13px] font-medium">工具权限确认</p>
                  <p className="text-[11px] text-muted-foreground">
                    自动注入 Claude/Codex hook，并在灵动岛下方显示决策卡片
                  </p>
                </div>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-violet-600"
                  checked={permissionUi.permissionUiEnabled}
                  disabled={permissionBusy}
                  data-testid="permission-ui-toggle"
                  onChange={(e) => {
                    setPermissionBusy(true);
                    void setPermissionUiEnabled(e.target.checked);
                  }}
                />
              </label>
            </div>
          )}

          {section === 'account' && (
            <PlaceholderSection title="账号">
              <p>个人助手账号与云端同步尚未接入。当前所有对话、Pin 与偏好均保存在本机 userData 目录。</p>
            </PlaceholderSection>
          )}

          {section === 'privacy' && (
            <PlaceholderSection title="隐私">
              <ul className="list-disc space-y-2 pl-4">
                <li>工具权限决策仅在本地处理；开启后会注入 Claude/Codex hook。</li>
                <li>OpenCode Gateway 仅监听 127.0.0.1，密码保存在本机。</li>
                <li>截图附加仅写入临时目录，不会自动上传。</li>
              </ul>
            </PlaceholderSection>
          )}

          {section === 'about' && (
            <PlaceholderSection title="关于">
              <p className="mb-2 font-medium text-foreground">Teamate × HermesPet UI</p>
              <p>桌面灵动岛 + 助手聊天 + Quick Ask，并保留 ASF 蜂群编排能力。</p>
              <p className="mt-2 text-[11px]">Electron 伴侣模式 · 托盘常驻 · 全局热键</p>
            </PlaceholderSection>
          )}
        </div>
      </div>
    </div>
  );
}

function HotkeyField(props: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  return (
    <label className="hermes-pet-panel flex flex-col gap-1 p-3">
      <span className="text-[12px] font-medium">{props.label}</span>
      <input
        className="rounded-lg border border-white/50 bg-white/40 px-2 py-1 font-mono text-[11px] outline-none"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function PlaceholderSection(props: {
  readonly title: string;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold">{props.title}</h3>
      <div className="rounded-xl border border-dashed border-white/50 bg-white/30 px-4 py-6 text-sm text-muted-foreground">
        {props.children}
      </div>
    </div>
  );
}
