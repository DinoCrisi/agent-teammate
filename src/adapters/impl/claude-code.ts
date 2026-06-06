/**
 * Claude Code platform adapter.
 *
 * Bridges the Anthropic Messages-style "Claude Code" API to the unified
 * {@link AgentAdapter} contract. The wire format we encode targets the
 * publicly documented JSON shape:
 *
 *   POST {baseUrl}/v1/messages
 *   {
 *     "model": <runtime.model>,
 *     "system": <system prompts joined>,
 *     "messages": [{ "role": "user", "content": <prompt + context> }],
 *     "metadata": { "session_id": ..., "task_id": ... }
 *   }
 *
 * The decoder accepts either:
 *   - the canonical non-streaming Messages response
 *     (`{ content: [{ type: 'text', text: ... }] }`), or
 *   - a structured artifact echo
 *     (`{ artifact: { content, log, tokensUsed } }`).
 *
 * Both shapes are translated into platform-independent
 * {@link AgentOutput} events (Property 16). Anything we cannot map is
 * surfaced as a normalized {@link AdapterError} (Property 17).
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

const PLATFORM = 'claude-code';

const CAPABILITIES: AgentCapabilities = {
  platform: PLATFORM,
  supportsStreaming: false,
  supportsTools: true,
  supportsSkills: true,
  maxContextTokens: 200_000,
  models: ['claude-3-5-sonnet', 'claude-3-5-haiku'],
};

const encode: RequestEncoder = (input, runtime) => {
  const systemParts: string[] = [];
  const userParts: string[] = [input.prompt];

  for (const item of input.context) {
    switch (item.kind) {
      case 'system':
        systemParts.push(item.text);
        break;
      case 'skill_index':
        systemParts.push(
          'Available skills (name — description):\n' +
            item.entries.map((e) => `${e.name} — ${e.description}`).join('\n'),
        );
        break;
      case 'skill_body':
        systemParts.push(`Skill ${item.id} body:\n${item.body}`);
        break;
      case 'mention':
        userParts.push(`(mention from ${item.from}): ${item.text}`);
        break;
      case 'prior_artifact':
        userParts.push(`Prior artifact log:\n${item.artifact.log}`);
        break;
    }
  }

  const url = stripTrailingSlash(runtime.baseUrl) + '/v1/messages';
  const body = JSON.stringify({
    model: runtime.model,
    system: systemParts.join('\n\n'),
    messages: [{ role: 'user', content: userParts.join('\n\n') }],
    metadata: { session_id: input.sessionId, task_id: input.taskId },
  });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': runtime.apiKey,
    'anthropic-version': '2023-06-01',
  };
  return { url, body, headers };
};

const decode: ResponseDecoder = (rawBody, push) => {
  const parsed = parseJson(rawBody);

  // Structured artifact echo.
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

  // Canonical Messages response.
  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { content?: unknown }).content)
  ) {
    const content = (parsed as { content: Array<{ type?: string; text?: string }> }).content;
    for (const block of content) {
      if (block.type === 'text' && typeof block.text === 'string') {
        push({ kind: 'text_delta', text: block.text });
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
    baseUrl: 'https://api.anthropic.com',
    apiKey: '',
    model: 'claude-3-5-sonnet',
  },
  encode,
  decode,
};

export function createClaudeCodeAdapter(config: PlatformAdapterConfig = {}): AgentAdapter {
  return createPlatformAdapter(DESCRIPTOR, config);
}

const factory: AgentAdapterFactory = (config) =>
  createClaudeCodeAdapter((config ?? {}) as PlatformAdapterConfig);

export default factory;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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
