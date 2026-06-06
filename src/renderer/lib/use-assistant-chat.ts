/**
 * Shared assistant chat state + CLI submit for island and studio panels.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCliPoolSnapshot, isCliBridgeAvailable, runCli, subscribeCliPool } from '../cli-bridge';
import type { CliAgentId } from '../cli-bridge';
import type { AgentConfig } from '../../shared/types';
import { parseCliAgentId, isCliAgent } from './agent-cli';
import {
  appendAssistantMessage,
  createAssistantThread,
  patchAssistantMessage,
  patchAssistantThread,
  setAssistantThreadStatus,
  useAssistantStore,
} from './assistant-bridge';

export interface UseAssistantChatOptions {
  readonly agentConfigs: readonly AgentConfig[];
}

export interface UseAssistantChatResult {
  readonly threads: ReturnType<typeof useAssistantStore>['threads'];
  readonly activeSlot: number;
  readonly activeThread: ReturnType<typeof useAssistantStore>['threads'][number] | undefined;
  readonly draft: string;
  readonly setDraft: (value: string) => void;
  readonly engineLabel: string;
  readonly setEngineLabel: (label: string) => void;
  readonly engineOptions: readonly string[];
  readonly error: string | null;
  readonly submitting: boolean;
  readonly running: boolean;
  readonly poolRunning: number;
  readonly handleSubmit: () => Promise<void>;
  readonly submitText: (text: string) => Promise<void>;
}

export function useAssistantChat(options: UseAssistantChatOptions): UseAssistantChatResult {
  const { agentConfigs } = options;
  const { threads, activeSlot } = useAssistantStore();
  const [draft, setDraft] = useState('');
  const [pool, setPool] = useState(getCliPoolSnapshot);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [engineLabel, setEngineLabel] = useState('在线 AI');

  const cliAgents = useMemo(
    () => agentConfigs.filter((a) => isCliAgent(a) && a.name.length > 0),
    [agentConfigs],
  );

  const engineOptions = useMemo(
    () => ['在线 AI', ...cliAgents.map((a) => a.name.replace(/^@/, ''))],
    [cliAgents],
  );

  const resolveEngineId = useCallback(
    (label: string): string => {
      if (label === '在线 AI') {
        const coordinator = agentConfigs.find((a) => a.isCoordinator);
        if (coordinator !== undefined) return coordinator.name;
        const cli = agentConfigs.find((a) => isCliAgent(a));
        return cli?.name ?? '@coordinator';
      }
      const match = cliAgents.find((a) => a.name.replace(/^@/, '') === label);
      return match?.name ?? label;
    },
    [agentConfigs, cliAgents],
  );

  const isCoordinatorEngine = useCallback(
    (engineId: string): boolean => {
      const agent = agentConfigs.find((a) => a.name === engineId);
      return agent?.isCoordinator === true || engineId === '@coordinator';
    },
    [agentConfigs],
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.slotIndex === activeSlot),
    [threads, activeSlot],
  );

  const running = pool.running > 0 || pool.queued > 0;

  useEffect(() => subscribeCliPool(setPool), []);

  const submitText = useCallback(
    async (text: string): Promise<void> => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;
      if (submitting || activeThread?.status === 'streaming') return;

      const engineId =
        activeThread?.engineLocked === true ? activeThread.engineId : resolveEngineId(engineLabel);

      let thread = activeThread;
      if (thread === undefined) {
        const created = await createAssistantThread({
          slotIndex: activeSlot,
          engineId,
          title: trimmed.slice(0, 48),
        });
        if (created === null) {
          setError('助手存储不可用');
          return;
        }
        thread = created;
      }

      await appendAssistantMessage({ threadId: thread.id, role: 'user', content: trimmed });
      setDraft('');

      if (isCoordinatorEngine(engineId) || !isCliBridgeAvailable()) {
        await appendAssistantMessage({
          threadId: thread.id,
          role: 'assistant',
          content: '协调者会话请在协作工作室中继续（已从助手同步）。',
        });
        await setAssistantThreadStatus(thread.id, 'done');
        return;
      }

      const agent = agentConfigs.find((a) => a.name === engineId);
      const cliId = agent !== undefined ? parseCliAgentId(agent.platform) : null;
      if (cliId === null) {
        setError('未找到可用 CLI 引擎');
        await appendAssistantMessage({
          threadId: thread.id,
          role: 'assistant',
          content: '未找到可用 CLI 引擎，请在设置中配置智能体。',
        });
        await setAssistantThreadStatus(thread.id, 'error');
        return;
      }

      await setAssistantThreadStatus(thread.id, 'streaming');
      const placeholder = await appendAssistantMessage({
        threadId: thread.id,
        role: 'assistant',
        content: '',
      });
      const assistantMsgId = placeholder?.id ?? null;

      try {
        let accumulated = '';
        const result = await runCli({
          id: cliId as CliAgentId,
          prompt: trimmed,
          sessionId: thread.sessionId,
          onRequestId: (requestId) => {
            void patchAssistantThread(thread.id, { cliRequestId: requestId });
          },
          onChunk: (_kind, chunk) => {
            accumulated += chunk;
            if (assistantMsgId !== null) {
              void patchAssistantMessage({
                threadId: thread.id,
                messageId: assistantMsgId,
                content: accumulated,
                persist: false,
              });
            }
          },
        });
        const out =
          accumulated.trim().length > 0
            ? accumulated.trim()
            : result.stdout.trim().length > 0
              ? result.stdout.trim()
              : result.stderr.trim() || '（无输出）';
        if (assistantMsgId !== null) {
          await patchAssistantMessage({
            threadId: thread.id,
            messageId: assistantMsgId,
            content: out,
            persist: true,
          });
        } else {
          await appendAssistantMessage({ threadId: thread.id, role: 'assistant', content: out });
        }
        if (result.sessionId !== undefined && result.sessionId.length > 0) {
          await patchAssistantThread(thread.id, { sessionId: result.sessionId });
        }
        await setAssistantThreadStatus(thread.id, result.exitCode === 0 ? 'done' : 'error');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (assistantMsgId !== null) {
          await patchAssistantMessage({
            threadId: thread.id,
            messageId: assistantMsgId,
            content: msg,
            persist: true,
          });
        } else {
          await appendAssistantMessage({ threadId: thread.id, role: 'assistant', content: msg });
        }
        await setAssistantThreadStatus(thread.id, 'error');
      }
    },
    [
      activeSlot,
      activeThread,
      agentConfigs,
      engineLabel,
      isCoordinatorEngine,
      resolveEngineId,
      submitting,
    ],
  );

  const handleSubmit = useCallback(async (): Promise<void> => {
    if (submitting) return;
    const text = draft.trim();
    if (text.length === 0) {
      setError('请输入消息');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await submitText(text);
    } finally {
      setSubmitting(false);
    }
  }, [draft, submitText, submitting]);

  return {
    threads,
    activeSlot,
    activeThread,
    draft,
    setDraft,
    engineLabel,
    setEngineLabel,
    engineOptions,
    error,
    submitting,
    running,
    poolRunning: pool.running,
    handleSubmit,
    submitText,
  };
}
