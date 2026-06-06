/**
 * OpenClaw platform adapter.
 *
 * OpenClaw exposes a JSON-RPC-flavored single-shot endpoint:
 *
 *   POST {baseUrl}/agent/run
 *   {
 *     "model": <runtime.model>,
 *     "session": <sessionId>,
 *     "task": <taskId>,
 *     "prompt": <combined prompt>,
 *     "context": [<AgentContextItem>...]
 *   }
 *
 * The response is either a structured artifact echo or a `text` /
 * `events` envelope; both are translated into platform-independent
 * {@link AgentOutput} events.
 *
 * Validates: Requirements 5.2, 5.3, 5.4
 */

import type { AgentAdapter, AgentAdapterFactory, AgentCapabilities, AgentOutput } from '../types';
import {
  createPlatformAdapter,
  type PlatformAdapterConfig,
  type PlatformAdapterDescriptor,
  type RequestEncoder,
  type ResponseDecoder,
} from './_platform';
import { AdapterError, isAgentOutput } from '../types';

const PLATFORM = 'openclaw';

const CAPABILITIES: AgentCapabilities = {
  platform: PLATFORM,
  supportsStreaming: false,
  supportsTools: true,
  supportsSkills: true,
  models: ['openclaw-default'],
};

const encode: RequestEncoder = (input, runtime) => {
  const url = stripTrailingSlash(runtime.baseUrl) + '/agent/run';
  const body = JSON.stringify({
    model: runtime.model,
    session: input.sessionId,
    task: input.taskId,
    prompt: input.prompt,
    context: input.context,
  });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${runtime.apiKey}`,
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
    text?: unknown;
    events?: unknown;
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

  // Pre-formatted events list — pass through after schema-checking.
  if (Array.isArray(obj.events)) {
    for (const ev of obj.events) {
      if (isAgentOutput(ev)) {
        push(ev as AgentOutput);
      }
    }
    push({ kind: 'status', status: 'completed' });
    return;
  }

  if (typeof obj.text === 'string') {
    push({ kind: 'text_delta', text: obj.text });
    push({ kind: 'status', status: 'completed' });
    return;
  }

  throw new AdapterError(`${PLATFORM}: unrecognized response shape`, { platform: PLATFORM });
};

const DESCRIPTOR: PlatformAdapterDescriptor = {
  capabilities: CAPABILITIES,
  defaults: {
    baseUrl: 'https://openclaw.local',
    apiKey: '',
    model: 'openclaw-default',
  },
  encode,
  decode,
};

export function createOpenClawAdapter(config: PlatformAdapterConfig = {}): AgentAdapter {
  return createPlatformAdapter(DESCRIPTOR, config);
}

const factory: AgentAdapterFactory = (config) =>
  createOpenClawAdapter((config ?? {}) as PlatformAdapterConfig);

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
