/**
 * Public API for the `orchestration` module.
 *
 * The orchestration engine owns the Swarm Session state machine: task
 * decomposition, dispatch, artifact submission, review, and finalization.
 * It collaborates with the rest of the system exclusively through the
 * message bus and through the ports declared in `./ports.ts`.
 *
 * Validates: Requirements 1.1 – 3.4, 9.3, 9.4
 */

export {
  createOrchestrationEngine,
  OrchestrationError,
  type CreateOrchestrationEngineOptions,
  type OrchestrationEngine,
  type OrchestrationErrorCode,
} from './engine';

export type {
  CoordinatorPort,
  DecompositionRequest,
  DecompositionResult,
  SkillBody,
  SkillIndexPort,
  SkillSelectionRequest,
  SkillSelectionResult,
  TaskTemplate,
  WorkerPort,
  WorkerRegistryPort,
} from './ports';
