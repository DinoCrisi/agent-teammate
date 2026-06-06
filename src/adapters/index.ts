/**
 * Public API for the `adapters` module.
 *
 * Defines the AgentAdapter contract, the registry that auto-discovers
 * concrete adapters under `src/adapters/impl/`, and the bundled adapter
 * implementations.
 */

export {
  AdapterError,
  AGENT_OUTPUT_KINDS,
  AGENT_STATUSES,
  isAgentAdapter,
  isAgentOutput,
  normalizeAdapterError,
  type AgentAdapter,
  type AgentAdapterFactory,
  type AgentCapabilities,
  type AgentContextItem,
  type AgentInput,
  type AgentOutput,
  type AgentStatus,
} from './types';

export {
  createAdapterRegistry,
  loadAdaptersFromModules,
  type AdapterModule,
  type AdapterRegistry,
  type AgentDescriptor,
} from './registry';

export { createAutoRegisteredRegistry } from './auto-register';
