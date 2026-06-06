/**
 * Codex platform adapter.
 *
 * Codex (OpenAI-style chat completions) speaks the standard
 * `/v1/chat/completions` shape:
 *
 *   POST {baseUrl}/v1/chat/completions
 *   {
 *     "model": <runtime.model>,
 *     "messages": [{ "role": "system" | "user" | "assistant", "content": ... }],
 *     "metadata": { "session_id": ..., "task_id": ... }
 *   }
 *
 * The decoder accepts either a structured artifact echo or the
 * canonical chat completion response, and translates both into
 * platform-independent {@link AgentOutput} events.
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

const PLATFORM = 'codex';

const CAPABILITIES: AgentCapabilities = {
  platform: PLATFORM,
  supportsStreaming: false,
  supportsTools: true,
  supportsSkills: true,
  maxContextTokens: 128_000,
  models: ['gpt-4o', 'gpt-4o-mini', 'o1-mini'],
};

const encode: RequestEncoder = (input, runtime) => {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  const systemParts: string[] = [];

  for (const item of input.context) {
    switch (item.kind) {
      case 'system':
        systemParts.push(item.text);
        break;
      case 'skill_index':
        systemParts.push(
          'Available skills:\n' +
            item.entries.map((e) => `- ${e.name}: ${e.description}`).join('\n'),
        );
        break;
      case 'skill_body':
        systemParts.push(`Skill ${item.id}:\n${item.body}`);
        break;
      case 'mention':
        messages.push({ role: 'user', content: `(mention from ${item.from}): ${item.text}` });
        break;
      case 'prior_artifact':
        messages.push({ role: 'assistant', content: `Prior log:\n${item.artifact.log}` });
        break;
    }
  }

  if (systemParts.length > 0) {
    messages.unshift({ role: 'system', content: systemParts.join('\n\n') });
  }
  messages.push({ role: 'user', content: input.prompt });

  const url = stripTrailingSlash(runtime.baseUrl) + '/v1/chat/completions';
  const body = JSON.stringify({
    model: runtime.model,
    messages,
    metadata: { session_id: input.sessionId, task_id: input.taskId },
  });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${runtime.apiKey}`,
  };
  return { url, body, headers };
};

const decode: ResponseDecoder = (rawBody, push) => {
  const parsed = parseJson(rawBody);

  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    'artifact' in parsed &&
    isArtifactShape((parsed as { artifact: unknown }).artifact)
  ) {
    const a = (parsed as { artifact: { content: unknown; log: string; tokensUsed: number } })
      .artifact;
    push({
      kind: 'artifact',
      artifact: { content: a.content, log: a.log, tokensUsed: a.tokensUsed },
    });
    push({ kind: 'status', status: 'completed' });
    return;
  }

  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { choices?: unknown }).choices)
  ) {
    const choices = (parsed as {
      choices: Array<{ message?: { content?: string } }>;
    }).choices;
    for (const choice of choices) {
      const text = choice.message?.content;
      if (typeof text === 'string') {
        push({ kind: 'text_delta', text });
      }
    }
    push({ kind: 'status', status: 'completed' });
    return;
  }

  throw new AdapterError(`${PLATFORM}: unrecognized response shape`, { platform: PLATFORM });
};

const DESCRIPTOR: PlatformAdapterDescriptor = {
  capabilities: CAPABILITIES,
  defaults: {
    baseUrl: 'https://api.openai.com',
    apiKey: '',
    model: 'gpt-4o',
  },
  encode,
  decode,
};

export function createCodexAdapter(config: PlatformAdapterConfig = {}): AgentAdapter {
  return createPlatformAdapter(DESCRIPTOR, config);
}

const factory: AgentAdapterFactory = (config) =>
  createCodexAdapter((config ?? {}) as PlatformAdapterConfig);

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
