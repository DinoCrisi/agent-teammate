/**
 * Runtime registry unit tests.
 *
 * Validates: Requirements 12.1, 12.2
 */

import { describe, expect, test } from 'vitest';
import { createRuntimeRegistry, localCliRuntimeId, mapCliToRuntime } from './registry';

describe('runtime registry', () => {
  test('upsert and list runtimes', () => {
    const reg = createRuntimeRegistry();
    const rt = mapCliToRuntime({
      hostId: 'local',
      platformKey: 'claude',
      label: 'Claude Code',
      available: true,
      version: '1.0.0',
    });
    reg.upsert(rt);
    expect(reg.list()).toHaveLength(1);
    expect(reg.get(localCliRuntimeId('local', 'claude'))?.status).toBe('online');
  });

  test('offline CLI maps to offline status', () => {
    const rt = mapCliToRuntime({
      hostId: 'local',
      platformKey: 'codex',
      label: 'Codex',
      available: false,
    });
    expect(rt.status).toBe('offline');
  });
});
