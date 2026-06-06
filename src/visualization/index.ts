/**
 * Public API for the `visualization` module.
 *
 * Renders the swarm topology and message-flow animations. The module
 * is consumed by the renderer process; it never imports from any peer
 * module other than `message-bus` (Requirement 11.3).
 */

export { SwarmCanvas, type SwarmCanvasProps } from './SwarmCanvas';
export {
  deriveVisualizationModel,
  agentStatusFromSession,
  deriveMode,
  deriveEdges,
  layoutNodes,
  type DeriveModelInput,
  type VisualizationModel,
  type VisualizationNode,
  type VisualizationEdge,
  type VisualizationParticle,
  type VisualizationMode,
  type VisNodeStatus,
} from './model';
export {
  ParticleStore,
  bindBusToStore,
  type ParticleSpawn,
  type ParticleStoreOptions,
  type BindOptions,
} from './particles';
