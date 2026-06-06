/**
 * Hermes platform adapter.
 *
 * Hermes uses a self-describing message envelope:
 *
 *   POST {baseUrl}/api/messages
 *   {
 *     "model": <runtime.model>,
 *     "ref": { "session": <sessionId>, "task": <taskId> },
 *     "input": <combined prompt + context items>
 *   }
 *
 * The response can be a structured artifact echo or an envelope
 * containing a `reply` string and optional `tool_calls` / `tool_results`
 * arrays. All shapes lower into platform-independent {@link AgentOutput}.
 *
 * Validates: Requirements 5.2, 5.3, 5.4
 */

import type { AgentAdapter, AgentAdapterFactory, AgentCapabilities } from '../types';
import {
  createPlatformAdapter,
  type PlatformAdapterConfig,
  type PlatformAdapterDescriptor,
  type RequestEncoder,
  type ResponseDecoder,
} from './_platform';
import { AdapterError } from '../types';

const PLATFORM = 'hermes';

const CAPABILITIES: AgentCapabilities = {
  platform: PLATFORM,
  supportsStreaming: false,
  supportsTools: true,
  supportsSkills: true,
  models: ['hermes-pro'],
};

const encode: RequestEncoder = (input, runtime) => {
  const url = stripTrailingSlash(runtime.baseUrl) + '/api/messages';
  const body = JSON.stringify({
    model: runtime.model,
    ref: { session: input.sessionId, task: input.taskId },
    input: {
      prompt: input.prompt,
      context: input.context,
    },
  });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Hermes-Token': runtime.apiKey,
  };
  return { url, body, headers };
};

const decode: ResponseDecoder = (rawBody, push) => {
  const parsed = parseJson(rawBody);
  if (parsed === null || typeof parsed !== 'object') {
    throw new AdapterError(`${PLATFORM}: unrecognized response shape`, { platform: PLATFORM });
  }
  const obj = parsed as {
    artifact?: unknown;
    reply?: unknown;
    tool_calls?: unknown;
    tool_results?: unknown;
  };

  if (isArtifactShape(obj.artifact)) {
    push({
      kind: 'artifact',
      artifact: {
        content: obj.artifact.content,
        log: obj.artifact.log,
        tokensUsed: obj.artifact.tokensUsed,
      },
    });
    push({ kind: 'status', status: 'completed' });
    return;
  }

  if (Array.isArray(obj.tool_calls)) {
    for (const tc of obj.tool_calls) {
      if (
        tc !== null &&
        typeof tc === 'object' &&
        typeof (tc as { id?: unknown }).id === 'string' &&
        typeof (tc as { name?: unknown }).name === 'string'
      ) {
        const t = tc as { id: string; name: string; arguments?: unknown };
        push({
          kind: 'tool_call',
          callId: t.id,
          name: t.name,
          arguments: 'arguments' in t ? t.arguments : null,
        });
      }
    }
  }

  if (Array.isArray(obj.tool_results)) {
    for (const tr of obj.tool_results) {
      if (
        tr !== null &&
        typeof tr === 'object' &&
        typeof (tr as { id?: unknown }).id === 'string'
      ) {
        const t = tr as { id: string; result?: unknown };
        push({ kind: 'tool_result', callId: t.id, result: 'result' in t ? t.result : null });
      }
    }
  }

  if (typeof obj.reply === 'string') {
    push({ kind: 'text_delta', text: obj.reply });
    push({ kind: 'status', status: 'completed' });
    return;
  }

  if (Array.isArray(obj.tool_calls) || Array.isArray(obj.tool_results)) {
    push({ kind: 'status', status: 'completed' });
    return;
  }

  throw new AdapterError(`${PLATFORM}: unrecognized response shape`, { platform: PLATFORM });
};

const DESCRIPTOR: PlatformAdapterDescriptor = {
  capabilities: CAPABILITIES,
  defaults: {
    baseUrl: 'https://hermes.local',
    apiKey: '',
    model: 'hermes-pro',
  },
  encode,
  decode,
};

export function createHermesAdapter(config: PlatformAdapterConfig = {}): AgentAdapter {
  return createPlatformAdapter(DESCRIPTOR, config);
}

const factory: AgentAdapterFactory = (config) =>
  createHermesAdapter((config ?? {}) as PlatformAdapterConfig);

export default factory;

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

function parseJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch (err) {
    throw new AdapterError(`${PLATFORM}: response is not valid JSON`, {
      platform: PLATFORM,
      cause: err,
    });
  }
}

function isArtifactShape(
  value: unknown,
): value is { content: unknown; log: string; tokensUsed: number } {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { content?: unknown; log?: unknown; tokensUsed?: unknown };
  return (
    'content' in v &&
    typeof v.log === 'string' &&
    typeof v.tokensUsed === 'number' &&
    Number.isFinite(v.tokensUsed)
  );
}
