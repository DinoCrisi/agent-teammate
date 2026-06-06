/**
 * Shared domain types for the Agent Swarm Framework.
 *
 * This module is the single source of truth for cross-module domain
 * shapes. Concrete behavior (parsers, stores, engines) is implemented
 * in the corresponding feature modules in later tasks; here we only
 * declare the data and the state-machine enumerations they share.
 *
 * Validates: Requirements 1.1, 2.1, 2.2, 6.1, 7.1, 9.2
 */

// ---------------------------------------------------------------------------
// Identifier aliases
// ---------------------------------------------------------------------------

export type SessionId = string;
export type TaskId = string;
export type AgentId = string;
/** Mention-channel handle, e.g. `@coordinator`. */
export type AgentName = string;
export type PlatformId = string;
export type SkillId = string;
export type PluginId = string;

// ---------------------------------------------------------------------------
// State-machine enumerations
// ---------------------------------------------------------------------------

/** Lifecycle states of a Swarm Session (see design.md §Architecture). */
export type SessionStatus =
  | 'created'
  | 'decomposing'
  | 'dispatching'
  | 'executing'
  | 'reviewing'
  | 'delivered';

/** Lifecycle states of a single Task Node within a Swarm Session. */
export type TaskStatus =
  | 'unassigned'
  | 'assigned'
  | 'in_progress'
  | 'submitted'
  | 'approved'
  | 'failed';

/**
 * Const-object companions for ergonomic, typo-proof references
 * (e.g. `SessionStatus.Delivered`). The string-literal union above
 * remains the authoritative type.
 */
export const SessionStatus = {
  Created: 'created',
  Decomposing: 'decomposing',
  Dispatching: 'dispatching',
  Executing: 'executing',
  Reviewing: 'reviewing',
  Delivered: 'delivered',
} as const satisfies Record<string, SessionStatus>;

export const TaskStatus = {
  Unassigned: 'unassigned',
  Assigned: 'assigned',
  InProgress: 'in_progress',
  Submitted: 'submitted',
  Approved: 'approved',
  Failed: 'failed',
} as const satisfies Record<string, TaskStatus>;

// ---------------------------------------------------------------------------
// Artifacts & deliveries
// ---------------------------------------------------------------------------

/** Output a Worker Agent returns when it finishes a Task Node. */
export interface Artifact {
  /** Structured output of the task (free-form, agent-specific). */
  content: unknown;
  /** Execution log captured while running the task. */
  log: string;
  /** Total tokens consumed producing this artifact. */
  tokensUsed: number;
}

/** Aggregated deliverable produced when every Task Node is approved. */
export interface DeliveryBundle {
  sessionId: SessionId;
  /** Coordinator's summary delivered to the user. */
  summary: string;
  /** Per-task artifacts that contributed to this delivery. */
  artifacts: Artifact[];
  deliveredAt: number;
}

/** Outcome of a Coordinator review of a submitted Task Node. */
export type ReviewDecision =
  | { kind: 'approved' }
  | { kind: 'rejected'; feedback: string };

// ---------------------------------------------------------------------------
// Task & session
// ---------------------------------------------------------------------------

export interface TaskNode {
  id: TaskId;
  parentId?: TaskId;
  /** Human-readable goal of this sub-task. */
  goal: string;
  /** Input payload routed to the assigned Worker Agent. */
  input: unknown;
  /** Coordinator-suggested handler, matched against agent personas. */
  suggestedAgent: AgentName;
  /** Resolved assignee after dispatch (undefined while `unassigned`). */
  assigneeId?: AgentId;
  status: TaskStatus;
  artifact?: Artifact;
  /** Coordinator feedback on a `rejected` review; absent otherwise. */
  reviewFeedback?: string;
  /** Wall-clock millis recorded when the task transitions to `assigned`. */
  assignedAt?: number;
  /** Error message recorded when the task transitions to `failed`. */
  errorMessage?: string;
}

export interface SwarmSession {
  id: SessionId;
  /** Verbatim user request that opened this session. */
  userRequest: string;
  status: SessionStatus;
  tasks: TaskNode[];
  createdAt: number;
  delivery?: DeliveryBundle;
}

// ---------------------------------------------------------------------------
// Collaboration message protocol
// ---------------------------------------------------------------------------

/** Discriminator for inter-agent collaboration messages. */
export type MessageKind =
  | 'task_dispatch'
  | 'artifact_submit'
  | 'mention'
  | 'review'
  | 'status';

export interface SwarmMessage {
  /** AgentName of the producer; `@user` for user-originated mentions. */
  sender: AgentName;
  receiver: AgentName;
  sessionId: SessionId;
  kind: MessageKind;
  /** Payload shape is determined by `kind`; validated by the parser. */
  payload: unknown;
  /** Wall-clock millis at the time the message was published. */
  timestamp: number;
}

// ---------------------------------------------------------------------------
// Agent configuration
// ---------------------------------------------------------------------------

export interface AgentPersona {
  systemPrompt: string;
  description: string;
  tags: string[];
}

export interface AgentApi {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AgentConfig {
  id: AgentId;
  name: AgentName;
  platform: PlatformId;
  persona: AgentPersona;
  api: AgentApi;
  skills: SkillId[];
  plugins: PluginId[];
  /** When true, this agent is eligible to act as coordinator. */
  isCoordinator?: boolean;
}

// ---------------------------------------------------------------------------
// Skills (Anthropic Agent Skills spec — folder + SKILL.md frontmatter)
// ---------------------------------------------------------------------------

/**
 * YAML frontmatter parsed from a Skill's root `SKILL.md`.
 *
 * `name` and `description` are required (Requirement 9.2, 9.7); additional
 * keys are preserved verbatim so future spec extensions
 * (e.g. `version`, `tags`, `requires`) survive a load/save round-trip.
 *
 * Validates: Requirements 9.2
 */
export interface SkillFrontmatter {
  /** Short identifier, e.g. `pdf-form-filler`. Non-empty. */
  name: string;
  /** Single-paragraph summary that drives progressive-disclosure selection. */
  description: string;
  /** Forward-compatible extension slot for unknown frontmatter keys. */
  [extra: string]: unknown;
}

/**
 * In-memory description of a single Skill folder. The folder always
 * contains a `SKILL.md`; `bundledFiles` lists every other file relative
 * to `folderPath` that may be referenced from the body and lazily read
 * via `SkillEngine.readBundledFile`.
 */
export interface SkillManifest {
  id: SkillId;
  /** Absolute path of the Skill's root folder on disk. */
  folderPath: string;
  frontmatter: SkillFrontmatter;
  /** SKILL.md content with the YAML frontmatter block removed. */
  body: string;
  /** Sibling files (paths relative to `folderPath`), excluding `SKILL.md`. */
  bundledFiles: string[];
}

/**
 * Compact entry placed into the Skill Index for progressive disclosure
 * — only the fields required for the Coordinator to decide whether to
 * load the full body.
 */
export interface SkillIndexEntry {
  id: SkillId;
  name: string;
  description: string;
}

/**
 * Serialized form of a Skill folder: a flat map from path-relative-to-the
 * -folder to file content. Used for round-trip tests and Bridge transfer.
 */
export type SerializedSkill = Record<string, string>;

// ---------------------------------------------------------------------------
// Runtime & execution (v2 — multica-style local runtimes)
// ---------------------------------------------------------------------------

export type RuntimeId = string;
export type ExecutionId = string;

/** Connectivity / health of a registered runtime. */
export type RuntimeStatus = 'online' | 'offline' | 'busy' | 'disconnected';

/**
 * A compute environment that can execute agent tasks (local machine CLI
 * slot, remote bridge peer, etc.). Inspired by Multica runtimes.
 */
export interface RuntimeDescriptor {
  readonly id: RuntimeId;
  /** Human label, e.g. "Claude Code (local)". */
  readonly label: string;
  /** Host identifier — `local` for this machine, or bridge peer id. */
  readonly hostId: string;
  /** CLI executable name or platform key, e.g. `claude`. */
  readonly platformKey: string;
  readonly status: RuntimeStatus;
  readonly version?: string;
  /** Wall-clock millis of last successful probe. */
  readonly lastSeenAt: number;
  readonly capabilities: readonly string[];
}

/** Lifecycle of a single CLI/API execution handle. */
export type ExecutionStatus =
  | 'queued'
  | 'claimed'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

/** Multica-style task execution bus event names. */
export type ExecutionEventName =
  | 'task:queued'
  | 'task:dispatch'
  | 'task:running'
  | 'task:progress'
  | 'task:completed'
  | 'task:failed'
  | 'task:cancelled';

export interface ExecutionHandle {
  readonly id: ExecutionId;
  readonly runtimeId: RuntimeId;
  readonly taskId?: TaskId;
  readonly sessionId?: SessionId;
  readonly status: ExecutionStatus;
  readonly queuedAt: number;
  readonly claimedAt?: number;
  readonly startedAt?: number;
  readonly finishedAt?: number;
  readonly errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Work items (v2 — paperclip-style issues, mapped to SwarmSession)
// ---------------------------------------------------------------------------

export type WorkItemId = string;

export type WorkItemStatus =
  | 'backlog'
  | 'todo'
  | 'in_progress'
  | 'in_review'
  | 'done'
  | 'cancelled';

/** Lightweight issue/ticket linked to an optional Swarm Session. */
export interface WorkItem {
  readonly id: WorkItemId;
  readonly title: string;
  readonly status: WorkItemStatus;
  readonly sessionId?: SessionId;
  readonly assigneeAgent?: AgentName;
  /** Optional project bucket (Multica `projects` alignment). */
  readonly projectKey?: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** Durable activity row for dashboard / audit (Phase 2 persistence). */
export interface ActivityEvent {
  readonly id: string;
  readonly action: string;
  readonly actorName: AgentName;
  readonly sessionId?: SessionId;
  readonly taskId?: TaskId;
  readonly createdAt: number;
  readonly details?: unknown;
}

// ---------------------------------------------------------------------------
// Scheduler / Heartbeat (v2 — Phase 2C, Paperclip-style)
// ---------------------------------------------------------------------------

export type WakeupJobId = string;

export type WakeupJobKind = 'heartbeat' | 'autopilot';

/** DB-backed wakeup queue entry. */
export interface WakeupJob {
  readonly id: WakeupJobId;
  readonly kind: WakeupJobKind;
  readonly agentName: AgentName;
  /** Minimum spacing between runs (ms). */
  readonly intervalMs: number;
  readonly nextRunAt: number;
  readonly enabled: boolean;
  /** Autopilot: WorkItem / session title template. */
  readonly title?: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}
