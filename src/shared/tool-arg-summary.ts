/**
 * Short tool argument label — HermesPet ClaudeCodeClient.toolArgSummary
 */

function short(s: string, max = 40): string {
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

function basename(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] ?? path;
}

/** Extract a ≤40 char summary from tool_use input for island display. */
export function toolArgSummary(name: string, input: Record<string, unknown> | null): string {
  if (input === null) return '';
  switch (name) {
    case 'Read':
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
      if (typeof input.file_path === 'string') return basename(input.file_path);
      break;
    case 'NotebookEdit':
      if (typeof input.notebook_path === 'string') return basename(input.notebook_path);
      break;
    case 'Bash':
      if (typeof input.command === 'string') return short(input.command);
      break;
    case 'BashOutput':
      return '查看输出';
    case 'Grep':
      if (typeof input.pattern === 'string') return `"${short(input.pattern, 30)}"`;
      break;
    case 'Glob':
      if (typeof input.pattern === 'string') return input.pattern;
      break;
    case 'WebFetch':
      if (typeof input.url === 'string') {
        try {
          return new URL(input.url).host;
        } catch {
          return short(input.url);
        }
      }
      break;
    case 'WebSearch':
      if (typeof input.query === 'string') return short(input.query);
      break;
    case 'TodoWrite':
      return '';
    case 'Task':
      if (typeof input.description === 'string') return short(input.description);
      break;
    default:
      break;
  }
  return '';
}

/** Strip display — max 24 chars, filename preferred. */
export function displayToolArg(arg: string): string {
  const trimmed = arg.trim();
  if (trimmed.length === 0) return '';
  const last = basename(trimmed);
  const candidate = last.length > 0 ? last : trimmed;
  return candidate.length > 24 ? `${candidate.slice(0, 22)}…` : candidate;
}
