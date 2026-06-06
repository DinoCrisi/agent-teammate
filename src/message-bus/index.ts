/**
 * Public API for the `message-bus` module.
 *
 * The message bus is the single allowed integration seam between
 * other modules (Requirements 11.3). Cross-device routing (Bridge
 * client) is layered on top in Task 13.
 */

export {
  createMessageBus,
  type MessageBus,
  type MessageFilter,
  type Unsubscribe,
  type MentionResult,
  type CreateMessageBusOptions,
} from './bus';

export {
  AgentQueue,
  createAgentStep,
  type InferenceFn,
} from './agent-queue';

export {
  createBridgeClient,
  BRIDGE_WS_OPEN,
  type BridgeClient,
  type BridgeClientOptions,
  type BridgeFrame,
  type PeerAgent,
  type WebSocketFactory,
  type WebSocketLike,
} from './bridge-client';
