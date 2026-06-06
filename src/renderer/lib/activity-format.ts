/**
 * Activity feed formatting — Paperclip `activity-format.ts` subset for ASF.
 */

import type { ActivityEvent, MessageKind, SessionId, SwarmMessage } from '../../shared/types';

export interface ActivityFeedItem {
  readonly id: string;
  readonly createdAt: number;
  readonly sessionId?: SessionId;
  readonly actorName: string;
  readonly verb: string;
  readonly detail?: string;
}

const MESSAGE_VERB: Record<MessageKind, string> = {
  task_dispatch: 'dispatched a task',
  artifact_submit: 'submitted an artifact',
  mention: 'mentioned an agent',
  review: 'reviewed a task',
  status: 'updated session status',
};

const STATUS_EVENT_VERB: Record<string, string> = {
  session_created: 'started a swarm session',
  session_delivered: 'delivered session results',
  session_decomposing: 'decomposed the session',
};

export function formatSwarmMessage(msg: SwarmMessage): ActivityFeedItem {
  let verb = MESSAGE_VERB[msg.kind] ?? msg.kind;
  let detail: string | undefined;

  if (msg.kind === 'status' && msg.payload !== undefined) {
    const payload = msg.payload as { event?: string };
    if (typeof payload.event === 'string') {
      verb = STATUS_EVENT_VERB[payload.event] ?? verb;
    }
  }

  if (msg.kind === 'task_dispatch' || msg.kind === 'artifact_submit') {
    detail = `${msg.sender} → ${msg.receiver}`;
  }

  return {
    id: `${msg.timestamp}-${msg.kind}-${msg.sessionId}`,
    createdAt: msg.timestamp,
    sessionId: msg.sessionId,
    actorName: msg.sender,
    verb,
    detail,
  };
}

export function formatActivityEvent(event: ActivityEvent): ActivityFeedItem {
  let verb = MESSAGE_VERB[event.action as MessageKind] ?? event.action;
  let detail: string | undefined;

  if (event.action === 'status' && event.details !== undefined) {
    const payload = event.details as { event?: string };
    if (typeof payload.event === 'string') {
      verb = STATUS_EVENT_VERB[payload.event] ?? verb;
    }
  }

  if (event.taskId !== undefined) {
    detail = `task ${event.taskId.slice(0, 8)}`;
  }

  return {
    id: event.id,
    createdAt: event.createdAt,
    sessionId: event.sessionId,
    actorName: event.actorName,
    verb,
    detail,
  };
}

/** Merge persisted + live feed, dedupe by id, newest first. */
export function mergeActivityFeed(
  persisted: readonly ActivityEvent[],
  live: readonly SwarmMessage[],
  limit: number,
): ActivityFeedItem[] {
  const seen = new Set<string>();
  const out: ActivityFeedItem[] = [];

  for (const event of persisted) {
    const item = formatActivityEvent(event);
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= limit) return out;
  }

  for (const msg of live) {
    const item = formatSwarmMessage(msg);
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= limit) break;
  }

  return out;
}
