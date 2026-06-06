/**
 * JSON codec for {@link SwarmSession} snapshots stored in SQLite.
 */

import type { SwarmSession } from '../shared/types';

export function serializeSession(session: SwarmSession): string {
  return JSON.stringify(session);
}

export function deserializeSession(raw: string): SwarmSession {
  const parsed: unknown = JSON.parse(raw);
  if (!isSwarmSession(parsed)) {
    throw new Error('invalid session snapshot in persistence store');
  }
  return parsed;
}

function isSwarmSession(value: unknown): value is SwarmSession {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.userRequest === 'string' &&
    typeof s.status === 'string' &&
    Array.isArray(s.tasks) &&
    typeof s.createdAt === 'number'
  );
}
