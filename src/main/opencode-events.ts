/**
 * OpenCode global SSE `/event` stream — permission.asked / question.asked routing.
 */

import type {
  PermissionRequest,
  QuestionInfo,
  QuestionOption,
  QuestionRequest,
} from '../shared/permission-types';
import {
  dismissOpencodePermission,
  showOpencodePermission,
  showOpencodeQuestion,
} from './permission-store';
import {
  getOpenCodeAuthHeader,
  getOpenCodeBaseUrl,
  getOpenCodeServerState,
  setOpenCodeSseAbort,
} from './opencode-server';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function primaryArgFromMetadata(metadata: Record<string, unknown>): string {
  for (const key of ['file_path', 'filePath', 'command', 'url', 'pattern', 'path']) {
    const v = metadata[key];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return '';
}

function mapOpencodePermission(props: Record<string, unknown>): PermissionRequest | null {
  const id = typeof props.id === 'string' ? props.id : '';
  const sessionId =
    typeof props.sessionID === 'string'
      ? props.sessionID
      : typeof props.sessionId === 'string'
        ? props.sessionId
        : '';
  const permission = typeof props.permission === 'string' ? props.permission : 'unknown';
  const metadata = asRecord(props.metadata) ?? {};
  const toolName =
    typeof metadata.tool === 'string'
      ? metadata.tool
      : permission.charAt(0).toUpperCase() + permission.slice(1);
  if (id.length === 0) return null;
  return {
    id,
    sessionId,
    toolName,
    primaryArg: primaryArgFromMetadata(metadata),
    metadata,
    source: 'opencode',
  };
}

function mapOpencodeQuestion(props: Record<string, unknown>): QuestionRequest | null {
  const id = typeof props.id === 'string' ? props.id : '';
  const sessionId =
    typeof props.sessionID === 'string'
      ? props.sessionID
      : typeof props.sessionId === 'string'
        ? props.sessionId
        : '';
  const rawQuestions = Array.isArray(props.questions) ? props.questions : [];
  const questions: QuestionInfo[] = [];
  for (const qRaw of rawQuestions) {
    const q = asRecord(qRaw);
    if (q === null) continue;
    const question = typeof q.question === 'string' ? q.question : '';
    const optionsRaw = Array.isArray(q.options) ? q.options : [];
    const options: QuestionOption[] = [];
    for (const o of optionsRaw) {
      const opt = asRecord(o);
      if (opt === null) continue;
      const label = typeof opt.label === 'string' ? opt.label : '';
      if (label.length === 0) continue;
      const description = typeof opt.description === 'string' ? opt.description : undefined;
      options.push(description !== undefined ? { label, description } : { label });
    }
    if (question.length === 0 || options.length === 0) continue;
    questions.push({
      question,
      options,
      multiple: q.multiple === true,
    });
  }
  if (id.length === 0 || questions.length === 0) return null;
  return { id, sessionId, questions, source: 'opencode' };
}

async function handleEvent(event: Record<string, unknown>): Promise<void> {
  const type = typeof event.type === 'string' ? event.type : '';
  const props = asRecord(event.properties);
  if (props === null) return;

  switch (type) {
    case 'permission.asked': {
      const req = mapOpencodePermission(props);
      if (req !== null) showOpencodePermission(req);
      break;
    }
    case 'permission.replied':
    case 'question.replied':
    case 'question.rejected': {
      const requestID =
        typeof props.requestID === 'string'
          ? props.requestID
          : typeof props.id === 'string'
            ? props.id
            : '';
      if (requestID.length > 0) dismissOpencodePermission(requestID);
      break;
    }
    case 'question.asked': {
      const req = mapOpencodeQuestion(props);
      if (req !== null) showOpencodeQuestion(req);
      break;
    }
    default:
      break;
  }
}

export function startOpenCodeEventStream(): void {
  const base = getOpenCodeBaseUrl();
  const auth = getOpenCodeAuthHeader();
  if (base === null || auth === null || !getOpenCodeServerState().ready) return;

  const controller = new AbortController();
  setOpenCodeSseAbort(controller);

  void (async () => {
    try {
      const res = await fetch(`${base}/event`, {
        headers: {
          Authorization: auth,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });
      if (!res.ok || res.body === null) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr.length === 0) continue;
          try {
            const event = JSON.parse(jsonStr) as Record<string, unknown>;
            await handleEvent(event);
          } catch {
            /* skip malformed */
          }
        }
      }
    } catch {
      /* SSE disconnect — server may restart */
    }
  })();
}

export async function replyOpenCodePermission(
  requestId: string,
  decision: 'once' | 'always' | 'reject',
): Promise<void> {
  const base = getOpenCodeBaseUrl();
  const auth = getOpenCodeAuthHeader();
  if (base === null || auth === null) return;
  try {
    await fetch(`${base}/permission/${requestId}/reply`, {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reply: decision }),
    });
  } catch {
    /* non-fatal */
  }
}

export async function replyOpenCodeQuestion(requestId: string, answers: string[][]): Promise<void> {
  const base = getOpenCodeBaseUrl();
  const auth = getOpenCodeAuthHeader();
  if (base === null || auth === null) return;
  try {
    await fetch(`${base}/question/${requestId}/reply`, {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ answers }),
    });
  } catch {
    /* non-fatal */
  }
}

export async function rejectOpenCodeQuestion(requestId: string): Promise<void> {
  const base = getOpenCodeBaseUrl();
  const auth = getOpenCodeAuthHeader();
  if (base === null || auth === null) return;
  try {
    await fetch(`${base}/question/${requestId}/reject`, {
      method: 'POST',
      headers: { Authorization: auth },
    });
  } catch {
    /* non-fatal */
  }
}
