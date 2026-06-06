/**
 * SkillIndexPort backed by the browser skill catalog (Skill Store).
 */

import type { SkillIndexPort } from '../../orchestration/ports';
import type { SkillId } from '../../shared/types';
import {
  getStoredSkill,
  loadSkillCatalog,
  toSkillIndexEntries,
} from './skill-store';

export function createCatalogSkillIndex(): SkillIndexPort {
  return {
    list() {
      return toSkillIndexEntries(loadSkillCatalog());
    },
    async loadBody(id: SkillId): Promise<string> {
      const skill = getStoredSkill(loadSkillCatalog(), id);
      if (skill === undefined) {
        throw new Error(`skill not found: ${id}`);
      }
      return skill.body;
    },
  };
}
