import type { AgentConfig } from '../../shared/types';

/** Stable key for skipping no-op orchestration rewires after save. */
export function agentConfigFingerprint(configs: readonly AgentConfig[]): string {
  return JSON.stringify(
    configs.map((a) => ({
      id: a.id,
      name: a.name,
      platform: a.platform,
      isCoordinator: a.isCoordinator,
      api: {
        baseUrl: a.api.baseUrl,
        model: a.api.model,
        hasKey: a.api.apiKey.length > 0,
      },
      persona: {
        description: a.persona.description,
        systemPrompt: a.persona.systemPrompt,
        tags: a.persona.tags,
      },
      skills: a.skills,
      plugins: a.plugins,
    })),
  );
}
