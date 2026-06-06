/**
 * Maps orchestration session state to paperclip-style WorkItem status.
 */

import type { SwarmSession, WorkItemStatus } from '../shared/types';

export function workItemStatusFromSession(session: SwarmSession): WorkItemStatus {
  switch (session.status) {
    case 'created':
    case 'decomposing':
      return 'todo';
    case 'dispatching':
    case 'executing':
      return 'in_progress';
    case 'reviewing':
      return 'in_review';
    case 'delivered':
      return 'done';
    default:
      return 'todo';
  }
}
