/**
 * Visual identity for CLI platforms and agents (HermesPet-inspired).
 */

import { parseCliAgentId, cliPlatformLabel } from './agent-cli';
import type { CliAgentId } from '../cli-bridge';

export interface PlatformStyle {
  readonly label: string;
  readonly color: string;
  readonly bgClass: string;
  readonly textClass: string;
}

const CLI_STYLES: Record<CliAgentId, PlatformStyle> = {
  claude: {
    label: 'Claude',
    color: '#d97757',
    bgClass: 'bg-[#d97757]/15',
    textClass: 'text-[#e8956f]',
  },
  codex: {
    label: 'Codex',
    color: '#10a37f',
    bgClass: 'bg-emerald-500/15',
    textClass: 'text-emerald-400',
  },
  openclaw: {
    label: 'OpenClaw',
    color: '#f97316',
    bgClass: 'bg-orange-500/15',
    textClass: 'text-orange-400',
  },
  hermes: {
    label: 'Hermes',
    color: '#64748b',
    bgClass: 'bg-muted/50',
    textClass: 'text-muted-foreground',
  },
  opencode: {
    label: 'OpenCode',
    color: '#0ea5e9',
    bgClass: 'bg-sky-500/15',
    textClass: 'text-sky-400',
  },
  gemini: {
    label: 'Gemini',
    color: '#4285f4',
    bgClass: 'bg-blue-500/15',
    textClass: 'text-blue-400',
  },
  copilot: {
    label: 'Copilot',
    color: '#737373',
    bgClass: 'bg-muted/50',
    textClass: 'text-muted-foreground',
  },
  'cursor-agent': {
    label: 'Cursor',
    color: '#22c55e',
    bgClass: 'bg-green-500/15',
    textClass: 'text-green-400',
  },
  kimi: {
    label: 'Kimi',
    color: '#ec4899',
    bgClass: 'bg-pink-500/15',
    textClass: 'text-pink-400',
  },
};

export function platformStyle(platform: string | undefined): PlatformStyle {
  const cliId = platform !== undefined ? parseCliAgentId(platform) : null;
  if (cliId !== null && CLI_STYLES[cliId] !== undefined) {
    return CLI_STYLES[cliId];
  }
  const label =
    platform !== undefined && platform.length > 0
      ? cliPlatformLabel(platform)
      : '其它';
  return {
    label,
    color: 'oklch(0.62 0 0)',
    bgClass: 'bg-muted/50',
    textClass: 'text-muted-foreground',
  };
}

export function resolveModeStyle(
  mode: string | undefined,
  agentPlatform?: string,
): PlatformStyle {
  if (mode === undefined || mode.length === 0) {
    return platformStyle(agentPlatform);
  }
  if (mode.startsWith('cli:')) return platformStyle(mode);
  const asCli = mode as CliAgentId;
  if (CLI_STYLES[asCli] !== undefined) return CLI_STYLES[asCli];
  if (mode.startsWith('@')) {
    return platformStyle(agentPlatform);
  }
  return platformStyle(`cli:${mode}`);
}
