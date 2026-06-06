/**
 * Hook that wires the orchestration `session_delivered` lifecycle event
 * to a single {@link distill} invocation.
 *
 * Per Requirement 11.3, the `skills` and `orchestration` modules must
 * not import each other directly — communication has to go through the
 * `message-bus` module. This file therefore exposes only a subscribe-
 * and-distill helper; the wiring layer in the main process is
 * responsible for connecting it to a concrete bus instance and
 * supplying a session-lookup function.
 *
 * Property 25 (Requirement 9.1) requires distillation to fire **exactly
 * once** per delivered session. The hook enforces that with an internal
 * id-set so duplicate `session_delivered` events (e.g. produced by
 * mis-routed bridge replays) do not double-distill.
 *
 * Validates: Requirements 9.1
 */

import type { MessageBus, Unsubscribe } from '../message-bus';
import type { SessionId, SkillManifest, SwarmSession } from '../shared/types';
import { distill, type DistillOptions } from './distill';
import type { SkillFsPort } from './fs-port';

export interface DistillHookOptions {
  readonly bus: MessageBus;
  readonly fs: SkillFsPort;
  /** Root directory under which new skill folders are created. */
  readonly targetRootDir: string;
  /**
   * Lookup function used to resolve the {@link SwarmSession} that
   * triggered the lifecycle event. Returns `undefined` when the
   * session is unknown (e.g. spurious bus event).
   */
  readonly getSession: (id: SessionId) => SwarmSession | undefined;
  /** Optional overrides applied to every distillation. */
  readonly options?: DistillOptions;
  /**
   * Optional callback fired after distillation completes — useful for
   * tests so they can assert on the resulting manifest.
   */
  readonly onDistilled?: (manifest: SkillManifest) => void;
  /**
   * Error sink invoked when a distillation throws. Defaults to
   * swallowing errors so a single bad session does not bring down the
   * subscriber.
   */
  readonly onError?: (err: unknown, sessionId: SessionId) => void;
}

/**
 * Subscribe to the message bus for `session_delivered` lifecycle
 * events and run {@link distill} for each unique session id observed.
 * Returns the bus unsubscribe handle.
 */
export function subscribeDistillOnDelivery(
  options: DistillHookOptions,
): Unsubscribe {
  const distilled = new Set<SessionId>();
  const { bus, getSession } = options;
  return bus.subscribe({ kind: 'status' }, (msg) => {
    const payload = msg.payload as
      | { event?: unknown; sessionId?: unknown }
      | undefined;
    if (payload === undefined) return;
    if (payload.event !== 'session_delivered') return;
    const sessionId =
      typeof payload.sessionId === 'string' ? payload.sessionId : undefined;
    if (sessionId === undefined) return;
    if (distilled.has(sessionId)) return; // already processed; idempotent
    const session = getSession(sessionId);
    if (session === undefined) return;
    distilled.add(sessionId);
    void runDistill(session, options);
  });
}

async function runDistill(
  session: SwarmSession,
  options: DistillHookOptions,
): Promise<void> {
  try {
    const manifest = await distill({
      session,
      targetRootDir: options.targetRootDir,
      fs: options.fs,
      options: options.options,
    });
    options.onDistilled?.(manifest);
  } catch (err) {
    options.onError?.(err, session.id);
  }
}
