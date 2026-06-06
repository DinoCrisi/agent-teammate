/**
 * Claude Code CLI adapter — wraps the Electron IPC CLI execution path
 * behind the {@link AgentAdapter} interface.
 *
 * Unlike `claude-code.ts` (HTTP API), this adapter spawns the local
 * `claude` CLI binary via the renderer's `cli-bridge` IPC and streams
 * stdout/stderr as {@link AgentOutput} events. This unifies the local
 * CLI path with the adapter layer so that orchestration code does not
 * need to know whether an agent runs locally or remotely.
 *
 * Validates: Requirements 5.1, 5.3, 5.4
 */

import {
  AdapterError,
  type AgentAdapter,
  type AgentCapabilities,
  type AgentInput,
  type AgentOutput,
} from '../types';
import { createOutputChannel, runNormalized } from './_base';
import { runCli, type CliAgentId } from '../../renderer/cli-bridge';

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

const CAPABILITIES: AgentCapabilities = {
  platform: 'claude-cli',
  supportsStreaming: true,
  supportsTools: true,
  supportsSkills: true,
  maxContextTokens: 200_000,
  models: ['claude-sonnet-4-6', 'claude-opus-4-7', 'claude-haiku-4-5'],
};

// ---------------------------------------------------------------------------
// Adapter factory (default export for auto-registration)
// ---------------------------------------------------------------------------

export interface ClaudeCliConfig {
  readonly model?: string;
}

function createClaudeCliAdapter(config?: Readonly<Record<string, unknown>>): AgentAdapter {
  const cfg = (config as ClaudeCliConfig | undefined) ?? {};
  const model = typeof cfg.model === 'string' && cfg.model.length > 0 ? cfg.model : undefined;

  // Per-task channels (keyed by taskId so concurrent tasks don't mix streams).
  const channels = new Map<string, ReturnType<typeof createOutputChannel>>();

  return {
    platform: CAPABILITIES.platform,

    async sendMessage(input: AgentInput): Promise<void> {
      const channel = createOutputChannel();
      channels.set(input.taskId, channel);

      await runNormalized(CAPABILITIES.platform, async () => {
        channel.push({ kind: 'status', status: 'started' });

        // Collect system-prompt context items.
        const sysParts: string[] = [];
        for (const ctx of input.context) {
          if (ctx.kind === 'system') sysParts.push(ctx.text);
        }
        const systemPrompt = sysParts.join('\n\n');

        let logBuf = '';
        let stdoutBuf = '';

        try {
          const result = await runCli({
            id: 'claude' as CliAgentId,
            prompt: input.prompt,
            model,
            systemPrompt: systemPrompt.length > 0 ? systemPrompt : undefined,
            sessionId: input.sessionId,
            onChunk: (kind, text) => {
              logBuf += `[${kind}] ${text}`;
              if (kind === 'stdout') {
                stdoutBuf += text;
                channel.push({ kind: 'text_delta', text });
              }
            },
          });

          if (result.exitCode !== 0) {
            const errMsg = result.stderr.slice(0, 400) || `exit code ${result.exitCode ?? 'null'}`;
            channel.fail(
              new AdapterError(`claude CLI failed: ${errMsg}`, { platform: CAPABILITIES.platform }),
              CAPABILITIES.platform,
            );
            return;
          }

          channel.push({
            kind: 'artifact',
            artifact: {
              content: stdoutBuf.trim(),
              log: logBuf,
              tokensUsed: estimateTokens(stdoutBuf),
            },
          });
        } catch (err) {
          channel.fail(err, CAPABILITIES.platform);
          return;
        }

        channel.push({ kind: 'status', status: 'completed' });
        channel.close();
      });
    },

    receiveResponse(): AsyncIterable<AgentOutput> {
      // Return the most recently created channel for this adapter instance.
      // Each sendMessage creates a fresh channel; receiveResponse consumes it.
      const channel = [...channels.values()].pop();
      if (channel === undefined) {
        return emptyIterable();
      }
      return channel.iterable();
    },

    getCapabilities(): AgentCapabilities {
      return CAPABILITIES;
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function estimateTokens(text: string): number {
  if (text.length === 0) return 0;
  return Math.max(1, Math.round(text.length / 4));
}

function emptyIterable(): AsyncIterable<AgentOutput> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<AgentOutput> {
      return {
        next(): Promise<IteratorResult<AgentOutput>> {
          return Promise.resolve({ value: undefined, done: true });
        },
      };
    },
  };
}

export default createClaudeCliAdapter;
