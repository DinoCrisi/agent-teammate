/**
 * Claude Code tool taxonomy — HermesPet ModeSprite.swift ToolKind port.
 */

export type ToolKind =
  | 'read'
  | 'write'
  | 'bash'
  | 'search'
  | 'web'
  | 'todo'
  | 'task'
  | 'thinking'
  | 'other';

export function toolKindFromName(toolName: string): ToolKind {
  switch (toolName) {
    case 'Read':
      return 'read';
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return 'write';
    case 'Bash':
    case 'BashOutput':
    case 'KillBash':
    case 'KillShell':
      return 'bash';
    case 'Grep':
    case 'Glob':
      return 'search';
    case 'WebFetch':
    case 'WebSearch':
      return 'web';
    case 'TodoWrite':
      return 'todo';
    case 'Task':
      return 'task';
    default: {
      const lower = toolName.toLowerCase();
      if (lower.includes('read')) return 'read';
      if (
        lower.includes('write') ||
        lower.includes('edit') ||
        lower.includes('patch') ||
        lower.includes('change')
      ) {
        return 'write';
      }
      if (
        lower.includes('shell') ||
        lower.includes('bash') ||
        lower.includes('command') ||
        lower.includes('exec')
      ) {
        return 'bash';
      }
      if (
        lower.includes('search') ||
        lower.includes('grep') ||
        lower.includes('find') ||
        lower.includes('glob')
      ) {
        return 'search';
      }
      if (
        lower.includes('web') ||
        lower.includes('fetch') ||
        lower.includes('http') ||
        lower.includes('url')
      ) {
        return 'web';
      }
      return 'other';
    }
  }
}

/** Chinese verb for island / header strip — HermesPet ToolKind.verb */
export function toolKindVerb(kind: ToolKind): string {
  switch (kind) {
    case 'read':
      return '正在读';
    case 'write':
      return '正在写';
    case 'bash':
      return '正在执行';
    case 'search':
      return '正在搜索';
    case 'web':
      return '正在浏览';
    case 'todo':
      return '更新清单';
    case 'task':
      return '派遣 subagent';
    case 'thinking':
      return '正在思考';
    case 'other':
      return '正在调用';
  }
}
