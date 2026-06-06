/**
 * Runtime module — local/remote compute registry and execution lifecycle.
 *
 * Public API for Electron main + renderer (via IPC bridge).
 */

export {
  createRuntimeRegistry,
  localCliRuntimeId,
  mapCliToRuntime,
  type RuntimeRegistry,
} from './registry';
export { createExecutionTracker, canTransition, ExecutionTransitionError, type ExecutionTracker } from './lifecycle';
export {
  createExecutionService,
  type ExecutionService,
  type ExecutionEmitter,
} from './execution-service';
export {
  ExecutionEvents,
  buildExecutionStatusPayload,
  buildExecutionProgressPayload,
  executionToSwarmMessage,
  eventForStatus,
  type ExecutionStatusPayload,
  type ExecutionProgressPayload,
} from './events';
