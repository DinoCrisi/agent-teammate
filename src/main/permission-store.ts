/**
 * Pending permission/question UI state + HTTP hook response resolvers.
 */

import type {
  PermissionDecision,
  PermissionRequest,
  PermissionUiSnapshot,
  QuestionRequest,
} from '../shared/permission-types';
import { EMPTY_PERMISSION_UI } from '../shared/permission-types';
import { isPermissionUiEnabled } from './hermes-preferences';

type HookResponder = (decision: PermissionDecision, reason?: string) => void;

let broadcast: ((snapshot: PermissionUiSnapshot) => void) | null = null;

let activePermission: PermissionRequest | null = null;
let activeQuestion: QuestionRequest | null = null;
const pendingHookResponses = new Map<string, HookResponder>();

export function setPermissionUiBroadcaster(fn: (snapshot: PermissionUiSnapshot) => void): void {
  broadcast = fn;
  fn(getPermissionUiSnapshot());
}

export function getPermissionUiSnapshot(): PermissionUiSnapshot {
  return {
    permission: activePermission,
    question: activeQuestion,
    permissionUiEnabled: isPermissionUiEnabled(),
  };
}

function emit(): void {
  broadcast?.(getPermissionUiSnapshot());
}

export function showPermissionRequest(request: PermissionRequest, respond: HookResponder): void {
  void import('./response-summary-store').then(({ dismissResponseSummary }) => {
    dismissResponseSummary('permission');
  });
  activePermission = request;
  pendingHookResponses.set(request.id, respond);
  emit();
}

/** OpenCode SSE permission.asked — reply via HTTP, not hook responder. */
export function showOpencodePermission(request: PermissionRequest): void {
  void import('./response-summary-store').then(({ dismissResponseSummary }) => {
    dismissResponseSummary('permission');
  });
  activePermission = request;
  emit();
}

export function showOpencodeQuestion(request: QuestionRequest): void {
  void import('./response-summary-store').then(({ dismissResponseSummary }) => {
    dismissResponseSummary('question');
  });
  activeQuestion = request;
  emit();
}

export function dismissOpencodePermission(requestId: string): void {
  if (activePermission?.id === requestId) activePermission = null;
  if (activeQuestion?.id === requestId) activeQuestion = null;
  pendingHookResponses.delete(requestId);
  emit();
}

export function showQuestionRequest(request: QuestionRequest): void {
  void import('./response-summary-store').then(({ dismissResponseSummary }) => {
    dismissResponseSummary('question');
  });
  activeQuestion = request;
  emit();
}

export function resolvePermissionDecision(
  requestId: string,
  decision: PermissionDecision,
  reason?: string,
): boolean {
  const respond = pendingHookResponses.get(requestId);
  if (respond === undefined) return false;
  pendingHookResponses.delete(requestId);
  if (activePermission?.id === requestId) activePermission = null;
  respond(decision, reason);
  emit();
  return true;
}

export function dismissQuestion(requestId: string): void {
  if (activeQuestion?.id === requestId) {
    activeQuestion = null;
    emit();
  }
}

export function answerQuestion(requestId: string, _answers: readonly (readonly string[])[]): void {
  if (activeQuestion?.id === requestId) {
    activeQuestion = null;
    emit();
  }
}

export function clearPermissionUi(): void {
  for (const [, respond] of pendingHookResponses) {
    respond('reject', 'dismissed');
  }
  pendingHookResponses.clear();
  activePermission = null;
  activeQuestion = null;
  emit();
}

export function notifyPermissionPrefsChanged(): void {
  emit();
}

export function buildPermissionRequest(
  payload: Record<string, unknown>,
  source: PermissionRequest['source'],
): PermissionRequest {
  const toolName = typeof payload.tool_name === 'string' ? payload.tool_name : 'Unknown';
  const toolInput =
    typeof payload.tool_input === 'object' && payload.tool_input !== null && !Array.isArray(payload.tool_input)
      ? (payload.tool_input as Record<string, unknown>)
      : {};
  const sessionId =
    typeof payload.session_id === 'string' && payload.session_id.length > 0
      ? payload.session_id
      : `ses_${Date.now()}`;
  const id = `per_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const primaryArg =
    (typeof toolInput.file_path === 'string' && toolInput.file_path) ||
    (typeof toolInput.command === 'string' && toolInput.command) ||
    (typeof toolInput.path === 'string' && toolInput.path) ||
    '';

  return {
    id,
    sessionId,
    toolName,
    primaryArg,
    metadata: { ...toolInput, tool: toolName },
    source,
  };
}
