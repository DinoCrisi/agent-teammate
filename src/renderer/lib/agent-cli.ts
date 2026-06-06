/**
 * Helpers for resolving CLI-backed {@link AgentConfig} entries.
 */

import type { AgentConfig } from '../../shared/types';
import type { CliAgentId } from '../cli-bridge';

const CLI_PREFIX = 'cli:';

export function parseCliAgentId(platform: string): CliAgentId | null {
  if (!platform.startsWith(CLI_PREFIX)) return null;
  const id = platform.slice(CLI_PREFIX.length);
  return id.length > 0 ? (id as CliAgentId) : null;
}

export function isCliAgent(config: AgentConfig): boolean {
  return parseCliAgentId(config.platform) !== null;
}

/** User-facing label for a `cli:*` platform string. */
export function cliPlatformLabel(platform: string): string {
  const id = parseCliAgentId(platform);
  if (id === null) return platform.length > 0 ? platform : '其它';
  switch (id) {
    case 'claude':
      return 'Claude Code';
    case 'codex':
      return 'Codex';
    case 'openclaw':
      return 'OpenClaw';
    case 'hermes':
      return 'Hermes';
    case 'opencode':
      return 'OpenCode';
    case 'gemini':
      return 'Gemini CLI';
    case 'copilot':
      return 'Copilot CLI';
    case 'cursor-agent':
      return 'Cursor Agent';
    case 'kimi':
      return 'Kimi';
    default:
      return id;
  }
}
