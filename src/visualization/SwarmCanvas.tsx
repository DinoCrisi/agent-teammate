/**
 * `<SwarmCanvas>` — React component that renders the swarm topology
 * with message-flow animations.
 *
 * The component is intentionally thin:
 *   - subscribes to the message bus and spawns one particle per
 *     published message (Property 23 / Requirement 8.3),
 *   - derives a {@link VisualizationModel} from session state on every
 *     render (Properties 22, 24),
 *   - paints the model onto an SVG so we can avoid a hard runtime
 *     dependency on a force-directed physics engine while preserving
 *     the visual contract from design.md.
 *
 * Validates: Requirements 8.1, 8.2, 8.3, 8.4
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { MessageBus } from '../message-bus';
import type { AgentName, SwarmSession } from '../shared/types';
import {
  deriveVisualizationModel,
  type VisNodeStatus,
  type VisualizationModel,
  type VisualizationParticle,
} from './model';
import { ParticleStore, bindBusToStore } from './particles';

// ---------------------------------------------------------------------------
// Visual constants
// ---------------------------------------------------------------------------

const NODE_RADIUS = 22;
const STATUS_COLOR: Readonly<Record<VisNodeStatus, string>> = {
  idle: '#9a9a9a',
  working: '#2c5fff',
  submitted: '#b85c00',
  approved: '#1e8e4f',
  failed: '#b42318',
};

// ---------------------------------------------------------------------------
// Public props
// ---------------------------------------------------------------------------

export interface SwarmCanvasProps {
  readonly session: SwarmSession;
  readonly agents: readonly AgentName[];
  readonly bus: MessageBus;
  /** Logical drawing area size; defaults to 600 × 400. */
  readonly width?: number;
  readonly height?: number;
  /** Particle lifetime in millis; defaults to the store's default. */
  readonly particleLifetimeMs?: number;
  /** Wall-clock provider; injectable for tests. */
  readonly now?: () => number;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SwarmCanvas(props: SwarmCanvasProps): JSX.Element {
  const {
    session,
    agents,
    bus,
    width = 600,
    height = 400,
    particleLifetimeMs,
    now = Date.now,
  } = props;

  // ParticleStore is owned by a ref so we never recreate it across
  // renders. Subscribing to the bus is a side-effect, so it lives in
  // useEffect.
  const storeRef = useRef<ParticleStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = new ParticleStore({ lifetimeMs: particleLifetimeMs });
  }

  // `tick` exists solely to force a re-render when the particle list
  // changes; React state holds the actual value to satisfy hook rules.
  const [, setTick] = useState(0);
  const [particles, setParticles] = useState<readonly VisualizationParticle[]>(
    () => storeRef.current!.list(),
  );

  useEffect(() => {
    const store = storeRef.current!;
    const unsubscribe = bindBusToStore(bus, store, {
      onSpawn: () => {
        setParticles(store.list());
        setTick((t) => t + 1);
      },
    });

    // Periodic pruning so old particles fall off without depending on a
    // requestAnimationFrame loop. 60Hz is plenty for this UI.
    const interval = setInterval(() => {
      store.prune(now());
      setParticles(store.list());
    }, 1000 / 60);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [bus, now]);

  const model: VisualizationModel = useMemo(
    () =>
      deriveVisualizationModel({
        session,
        agents,
        particles,
        width,
        height,
      }),
    [session, agents, particles, width, height],
  );

  // Map id → position for fast edge / particle lookups.
  const nodePositions = useMemo(() => {
    const map = new Map<AgentName, { x: number; y: number }>();
    for (const n of model.nodes) map.set(n.id, { x: n.x, y: n.y });
    return map;
  }, [model.nodes]);

  return (
    <svg
      role="img"
      aria-label="蜂群可视化"
      data-mode={model.mode}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        background:
          'radial-gradient(700px 400px at 50% 40%, rgba(44, 95, 255, 0.05), transparent 70%), #fbfbfa',
        borderRadius: 12,
        border: '1px solid var(--border-0)',
      }}
    >
      {/* Edges — straight lines whose thickness scales with active flow count. */}
      <g data-testid="swarm-edges">
        {model.edges.map((edge) => {
          const from = nodePositions.get(edge.from);
          const to = nodePositions.get(edge.to);
          if (from === undefined || to === undefined) return null;
          return (
            <line
              key={`${edge.from}->${edge.to}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke="#2c5fff"
              strokeOpacity={0.3}
              strokeWidth={Math.min(1 + edge.count, 5)}
              strokeLinecap="round"
            />
          );
        })}
      </g>

      {/* Particles — drawn at the linear interpolation point between endpoints. */}
      <g data-testid="swarm-particles">
        {model.particles.map((p) => {
          const from = nodePositions.get(p.from);
          const to = nodePositions.get(p.to);
          if (from === undefined || to === undefined) return null;
          // Simple sin-driven progress so the particle visibly moves
          // even without external state changes.
          const phase = ((now() - p.startedAt) / 1000) % 1;
          const t = clamp01(phase);
          const x = from.x + (to.x - from.x) * t;
          const y = from.y + (to.y - from.y) * t;
          return <circle key={p.id} cx={x} cy={y} r={4} fill="#2c5fff" />;
        })}
      </g>

      {/* Nodes — coloured by derived status. Idle mode adds a "breathing" hint. */}
      <g data-testid="swarm-nodes">
        {model.nodes.map((node) => (
          <g key={node.id} transform={`translate(${node.x} ${node.y})`}>
            <circle
              r={NODE_RADIUS}
              fill="#ffffff"
              stroke={STATUS_COLOR[node.status]}
              strokeWidth={2}
              data-status={node.status}
            >
              {model.mode === 'idle' && (
                <animate
                  attributeName="r"
                  values={`${NODE_RADIUS - 1};${NODE_RADIUS + 1};${NODE_RADIUS - 1}`}
                  dur="2.4s"
                  repeatCount="indefinite"
                />
              )}
            </circle>
            <circle r={6} fill={STATUS_COLOR[node.status]} />
            <text
              y={NODE_RADIUS + 16}
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontSize={12}
              fontWeight={500}
              fill="#4a4a4a"
            >
              {node.id}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}
