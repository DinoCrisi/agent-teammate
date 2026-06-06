import { describe, expect, it } from 'vitest';

/** Inline test of hook response mapping (mirrors permission-hook-server). */
type PermissionDecision = 'once' | 'always' | 'reject';
type HookSource = 'claude' | 'codex' | 'unknown';

function hookResponseBody(source: HookSource, decision: PermissionDecision): Record<string, unknown> {
  if (source === 'claude') {
    const perm = decision === 'reject' ? 'deny' : 'allow';
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: perm } };
  }
  if (source === 'codex') {
    const behavior = decision === 'reject' ? 'deny' : 'allow';
    return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior } } };
  }
  return {};
}

describe('permission hook responses', () => {
  it('maps claude allow/deny', () => {
    expect(hookResponseBody('claude', 'once')).toEqual({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' },
    });
    expect(hookResponseBody('claude', 'reject')).toEqual({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' },
    });
  });

  it('maps codex allow/deny', () => {
    expect(hookResponseBody('codex', 'always')).toEqual({
      hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } },
    });
  });
});
