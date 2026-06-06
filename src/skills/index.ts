/**
 * Public API for the `skills` module.
 *
 * Skill folder loading, on-demand bundled-file reads, distillation of
 * delivered Swarm Sessions, and folder ↔ {@link SerializedSkill}
 * (de)serialization. The module communicates with `orchestration`
 * exclusively through the message bus (Requirement 11.3) — the
 * {@link subscribeDistillOnDelivery} helper is the seam.
 *
 * Validates: Requirements 9.1 – 9.7
 */

export { SkillLoadError } from './errors';
export type { SkillFsPort } from './fs-port';

export { buildSkillIndex, readSkillIndexEntry } from './loader';
export type { BuildSkillIndexOptions } from './loader';

export { createSkillEngine } from './engine';
export type { SkillEngine, SkillEngineOptions } from './engine';

export { serialize, deserialize } from './codec';
export type { DeserializeOptions, SerializeOptions } from './codec';

export { distill } from './distill';
export type { DistillOptions, DistillRequest } from './distill';

export { subscribeDistillOnDelivery } from './distill-hook';
export type { DistillHookOptions } from './distill-hook';

export { parseSkillMarkdown, printSkillMarkdown } from './frontmatter';

export { findMatchingSkills, findMatchingSkillIds } from './search';
export type { SkillSearchResult } from './search';
