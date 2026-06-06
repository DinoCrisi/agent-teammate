import { describe, expect, test, vi } from 'vitest';
import { createMemoryPersistenceStore } from '../persistence';
import { startScheduler } from './index';

describe('startScheduler', () => {
  test('fires autopilot handler for due jobs', async () => {
    vi.useFakeTimers();
    const store = createMemoryPersistenceStore({ now: () => 1_000 });
    await store.migrate();
    await store.createWakeupJob({
      kind: 'autopilot',
      agentName: '@worker',
      intervalMs: 60_000,
      nextRunAt: 500,
      title: 'cron task',
    });

    const onAutopilot = vi.fn(async () => {});
    const handle = startScheduler({
      store,
      tickMs: 1_000,
      now: () => 1_000,
      handlers: {
        onHeartbeat: async () => {},
        onAutopilot,
      },
    });

    await vi.advanceTimersByTimeAsync(1_500);
    expect(onAutopilot).toHaveBeenCalledTimes(1);
    handle.stop();
    vi.useRealTimers();
  });
});
