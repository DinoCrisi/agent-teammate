# Design Document

## Overview

智能体蜂群协作框架（Agent Swarm Framework, ASF）是一款 Electron 桌面应用，按照"协调者—工作者"拓扑组织异构智能体（Claude Code、Codex、OpenClaw、Hermes 等）共同完成任务。核心理念：

- **统一适配层**：用 Agent Adapter 接口屏蔽各平台差异，让协调者像调用本地函数一样调度异构 agent。
- **明确的会话状态机**：Swarm Session 与 Task Node 的状态在系统中是单一可信源，UI 与可视化都从中派生。
- **可机器校验的协议**：协作消息和配置都有正式语法、解析器与 pretty printer，支持序列化往返。
- **自我进化**：成功的会话经 Skill Distillation 转换为可复用 Skill，下一次同类请求直接命中。
- **跨设备一等公民**：本地 agent 与远端 agent（经 Bridge Server）暴露同一接口，协调者无差别调度。
- **模块化**：6 个独立模块，仅通过 message-bus 互通，便于维护与替换。

参考拓扑：Kimi 多智能体蜂群（Coordinator + Worker）、cc-haha、MiroFish、multica、paperclip。

## Architecture

### 进程拓扑

```mermaid
flowchart TB
    subgraph Renderer["Electron Renderer (UI)"]
        UI[React UI Layer]
        Viz[Swarm Visualization]
        Cfg[Configuration Panel]
        Mention[Mention Channel]
    end
    subgraph Main["Electron Main Process"]
        Orc[Orchestration Engine]
        Bus[Message Bus]
        Reg[Adapter Registry]
        Skill[Skill Engine]
        Store[Config & Skill Store]
    end
    subgraph External["External Agents"]
        CC[Claude Code]
        CD[Codex]
        OC[OpenClaw]
        HE[Hermes]
    end
    Bridge[(Bridge Server)]
    RemoteDev[Remote Device Client]

    UI <--> Bus
    Viz <--> Bus
    Cfg <--> Store
    Mention <--> Bus
    Orc <--> Bus
    Skill <--> Bus
    Orc <--> Reg
    Reg <--> CC
    Reg <--> CD
    Reg <--> OC
    Reg <--> HE
    Bus <--> Bridge
    Bridge <--> RemoteDev
    Skill <--> Store
```

### 模块划分（前端 + Electron 主进程共享）

| 模块 | 职责 | 公共 API（出口）|
|---|---|---|
| `orchestration` | 任务拆解、分派、审查、会话状态机 | `createSession`, `submitArtifact`, `reviewArtifact` |
| `visualization` | 蜂群拓扑渲染与动效 | `<SwarmCanvas>`, `useSwarmAnimation` |
| `configuration` | 智能体配置、Persona、API、Skill、Plugin 持久化 | `loadConfig`, `saveConfig`, `serializeConfig`, `deserializeConfig` |
| `message-bus` | 进程内/跨设备消息分发，唯一允许跨模块直接引用 | `publish`, `subscribe`, `mention` |
| `adapters` | 各平台 Agent Adapter 实现与注册表 | `registerAdapter`, `AdapterRegistry`, 各 `*Adapter` |
| `skills` | Skill 定义、提炼、检索、调用 | `distillSession`, `findMatchingSkills`, `serializeSkill` |

依赖规则：除 `message-bus` 之外，任意两个模块之间不允许直接相互引用，必须通过 message-bus 传递事件。该规则由依赖图工具（`madge` 或 `dependency-cruiser`）在 CI 校验。

### 会话状态机

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Decomposing : Coordinator 接收请求
    Decomposing --> Dispatching : 输出 Task Nodes
    Dispatching --> Executing : 全部已分派
    Executing --> Reviewing : 全部 submitted
    Reviewing --> Executing : 任一 rejected
    Reviewing --> Delivered : 全部 approved
    Delivered --> [*]
```

Task Node 子状态机：

```mermaid
stateDiagram-v2
    [*] --> Unassigned
    Unassigned --> Assigned : 派发
    Assigned --> InProgress : Worker 接收
    InProgress --> Submitted : 提交产物
    InProgress --> Failed : 抛错
    Submitted --> Approved : 协调者通过
    Submitted --> Assigned : 协调者打回
    Approved --> [*]
    Failed --> Assigned : 重试
```

### 跨设备协作

Bridge Server 是一个轻量 WebSocket 中继，使用同一个协作消息协议（与本地总线相同语法）。客户端登录后注册自己的 agent 清单；协调者派发任务时由 message-bus 决定走本地还是经 Bridge 路由。Bridge Server 不存储业务数据，仅做转发与在线状态广播。

## Components and Interfaces

### `orchestration`

```ts
interface OrchestrationEngine {
  createSession(userRequest: string): Promise<SessionId>;
  decompose(sessionId: SessionId): Promise<TaskNode[]>;
  dispatch(sessionId: SessionId): Promise<void>;
  submitArtifact(taskId: TaskId, artifact: Artifact): Promise<void>;
  reviewArtifact(taskId: TaskId): Promise<ReviewDecision>;
  finalize(sessionId: SessionId): Promise<DeliveryBundle>;
}
```

### `adapters`

```ts
interface AgentAdapter {
  readonly platform: PlatformId;        // 'claude-code' | 'codex' | 'openclaw' | 'hermes' | ...
  sendMessage(input: AgentInput): Promise<void>;
  receiveResponse(): AsyncIterable<AgentOutput>;
  getCapabilities(): AgentCapabilities;
}

interface AdapterRegistry {
  register(adapter: AgentAdapter): void;
  get(agentId: AgentId): AgentAdapter;
  list(): AgentDescriptor[];
}
```

适配器注册表使用插件式发现：每个 `*Adapter` 文件 `export default` 一个工厂函数，启动时通过约定路径自动加载，无需改 orchestration 代码。

### `message-bus`

```ts
interface MessageBus {
  publish(msg: SwarmMessage): void;
  subscribe(filter: MessageFilter, handler: (msg: SwarmMessage) => void): Unsubscribe;
  mention(target: AgentName, content: string, sessionId: SessionId): void;
}
```

### `configuration`

```ts
interface AgentConfig {
  id: AgentId;
  name: string;
  platform: PlatformId;
  persona: { systemPrompt: string; description: string; tags: string[] };
  api: { baseUrl: string; apiKey: string; model: string };
  skills: SkillId[];
  plugins: PluginId[];
}

interface ConfigStore {
  load(): Promise<AgentConfig[]>;
  save(configs: AgentConfig[]): Promise<void>;
  serialize(configs: AgentConfig[]): string;
  deserialize(s: string): AgentConfig[];
}
```

### `skills`

Skill 遵循 [Anthropic Agent Skills 规范](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview)：每个 Skill 是一个文件夹，包含一个根 `SKILL.md` 与可选的脚本 / 模板 / 参考文件。`SKILL.md` 以 YAML frontmatter 起始，`name` 与 `description` 为必填，正文为 Markdown 形式的指令。

**渐进式披露（Progressive Disclosure）**：

1. 启动时仅扫描 `~/.asf/skills/**/SKILL.md` 的 frontmatter，构建一个 *Skill Index*（仅 `name` + `description`）。
2. Coordinator 拆解前把整个 Skill Index 注入上下文（每个 skill 几十字节），不读全文。
3. 模型自主决定调用某个 skill 时，再把对应 `SKILL.md` 正文注入上下文。
4. 正文内若引用了同文件夹内的 `scripts/foo.py`、`reference/bar.md`，仅在该引用被实际触发时才读取该文件。

```ts
interface SkillFrontmatter {
  name: string;                    // 短名，如 "pdf-form-filler"
  description: string;             // 单段说明，模型据此决定何时启用
  // 允许扩展字段：version, tags, requires, ...
}

interface SkillManifest {           // 内存中的 Skill 描述
  id: SkillId;                     // 由文件夹路径派生
  folderPath: string;              // 绝对路径
  frontmatter: SkillFrontmatter;
  body: string;                    // SKILL.md 去除 frontmatter 后的 Markdown 正文
  bundledFiles: string[];          // 同文件夹内可被正文引用的相对路径列表
}

interface SkillIndexEntry {
  id: SkillId;
  name: string;
  description: string;
}

interface SkillEngine {
  // 扫描 skill 根目录，构建 index（仅读 frontmatter）
  buildIndex(rootDir: string): Promise<SkillIndexEntry[]>;
  // 按 id 加载完整 manifest（读取 SKILL.md 全文）
  load(id: SkillId): Promise<SkillManifest>;
  // 读取 manifest 引用的捆绑文件
  readBundledFile(id: SkillId, relPath: string): Promise<string>;
  // 从一个成功 session 中蒸馏出 SKILL.md + 可选附件，写入新文件夹
  distill(session: SwarmSession, targetDir: string): Promise<SkillManifest>;
  // SkillManifest <-> 文件夹 之间的序列化
  serialize(m: SkillManifest): SerializedSkill;        // { 'SKILL.md': string, ...其它文件 }
  deserialize(s: SerializedSkill): SkillManifest;
}
```

`SerializedSkill` 是从相对路径到文件内容的字典，便于做 round-trip 测试与 Bridge 跨设备分发。

### `visualization`

基于 React + Framer Motion + Canvas/SVG 实现：
- 节点：每个 agent 一个圆形节点，状态映射到颜色（idle/working/submitted/approved/failed）。
- 边：协作消息发送时触发粒子沿边运动的动画。
- 空闲：所有节点呼吸式缩放（scale 0.95 → 1.05，1s 周期）。
- 拓扑布局：使用 force-directed layout（d3-force），coordinator 居中。

## Data Models

```ts
type SessionStatus =
  | 'created' | 'decomposing' | 'dispatching'
  | 'executing' | 'reviewing' | 'delivered';

type TaskStatus =
  | 'unassigned' | 'assigned' | 'in_progress'
  | 'submitted' | 'approved' | 'failed';

interface SwarmSession {
  id: SessionId;
  userRequest: string;
  status: SessionStatus;
  tasks: TaskNode[];
  createdAt: number;
  delivery?: DeliveryBundle;
}

interface TaskNode {
  id: TaskId;
  parentId?: TaskId;
  goal: string;
  input: unknown;
  suggestedAgent: AgentName;
  assigneeId?: AgentId;
  status: TaskStatus;
  artifact?: Artifact;
  reviewFeedback?: string;
  assignedAt?: number;
}

interface Artifact {
  content: unknown;
  log: string;
  tokensUsed: number;
}

interface SwarmMessage {
  sender: AgentName;     // '@user' for user-originated mentions
  receiver: AgentName;
  sessionId: SessionId;
  kind: MessageKind;     // 'task_dispatch' | 'artifact_submit' | 'mention' | 'review' | ...
  payload: unknown;
  timestamp: number;
}
```

### 协作消息语法（EBNF）

```
Message      ::= '{' Field (',' Field)* '}'
Field        ::= 'sender' ':' AgentName
              |  'receiver' ':' AgentName
              |  'session_id' ':' Uuid
              |  'kind' ':' Kind
              |  'payload' ':' JsonValue
              |  'timestamp' ':' Integer
AgentName    ::= '"' '@' [A-Za-z0-9_\-]+ '"'
Kind         ::= '"' ('task_dispatch'|'artifact_submit'|'mention'|'review'|'status') '"'
Uuid         ::= '"' [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12} '"'
JsonValue    ::= 标准 JSON 值
```

(此处先停笔，用 prework 工具分析所有验收标准的可测性，再撰写 Correctness Properties。)


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Unique session IDs
*For any* sequence of user requests passed to `createSession`, all returned session IDs are pairwise distinct and non-empty.
**Validates: Requirements 1.1**

### Property 2: Decomposition is structurally valid
*For any* Swarm Session created from a non-empty user request, the Task Node list produced by the Coordinator's decomposition contains only nodes whose `goal`, `input`, and `suggestedAgent` fields are present and non-empty.
**Validates: Requirements 1.2**

### Property 3: Dispatch respects suggested-agent matching
*For any* Task Node and any registered Worker Agent set, after dispatch:
- if at least one agent's name matches the task's `suggestedAgent`, the task's `assigneeId` is set to that agent and `status` is `assigned`;
- otherwise, the task's `status` is `unassigned` and `assigneeId` is undefined.

**Validates: Requirements 1.3, 1.4**

### Property 4: Dispatch sets state and timestamp atomically
*For any* Task Node that becomes `assigned`, the value of `assignedAt` is a number greater than 0 set in the same transition.
**Validates: Requirements 1.5**

### Property 5: Worker start transitions to in_progress
*For any* Task Node with status `assigned`, after the assigned Worker invokes its start handler the task's status is `in_progress`.
**Validates: Requirements 2.1**

### Property 6: Artifact submission has required structure and routes to coordinator
*For any* Task Node with status `in_progress` and any artifact submitted by its Worker, the artifact contains `content`, `log`, and `tokensUsed` fields, the task's status becomes `submitted`, and the message bus delivers exactly one message of `kind = 'artifact_submit'` whose `receiver` is the coordinator.
**Validates: Requirements 2.2, 2.3**

### Property 7: Worker failures are recorded
*For any* Task Node with status `in_progress` and any thrown error during execution, the task's status becomes `failed` and the task carries the original error message.
**Validates: Requirements 2.4**

### Property 8: Review decisions are binary and propagate state correctly
*For any* Task Node with status `submitted`, the Coordinator's review output is exactly one of `{approved, rejected}`, and:
- if the output is `rejected`, the task's status becomes `assigned` and `reviewFeedback` is non-empty;
- if the output is `approved`, the task's status becomes `approved`.

**Validates: Requirements 3.1, 3.2**

### Property 9: Full approval implies delivery
*For any* Swarm Session in which every Task Node has status `approved`, after `finalize` the session's status is `delivered` and `delivery` is non-undefined.
**Validates: Requirements 3.3**

### Property 10: Delivery emits a UI event
*For any* Swarm Session that transitions to `delivered`, exactly one `session_delivered` event is published on the message bus with the session ID as payload.
**Validates: Requirements 3.4**

### Property 11: Mention input visibility tracks session status
*For any* Swarm Session and the resulting UI render, the Mention Channel input is present in the rendered tree if and only if the session's status is not `delivered`.
**Validates: Requirements 4.1**

### Property 12: Mentions route only to the targeted agent
*For any* set of registered agents and any user message starting with `@<name>` where `<name>` is registered, after `bus.mention(...)` the queue of the agent named `<name>` contains the message exactly once and every other agent's queue is unchanged.
**Validates: Requirements 4.2**

### Property 13: Mentions are consumed before the next inference step
*For any* agent whose mention queue is non-empty, the next call to that agent's `step()` consumes at least the head of the queue before issuing any inference call.
**Validates: Requirements 4.3**

### Property 14: Invalid mentions are rejected without side effects
*For any* user message starting with `@<name>` where `<name>` is not in the current Swarm Session, `bus.mention(...)` returns a `not_found` error and the queues of all agents are byte-for-byte unchanged.
**Validates: Requirements 4.4**

### Property 15: Adapter interface contract
*For any* adapter returned by `AdapterRegistry.get`, the returned object exposes callable `sendMessage`, `receiveResponse`, and `getCapabilities` members and a non-empty `platform` identifier.
**Validates: Requirements 5.1, 5.2**

### Property 16: Adapter responses conform to a platform-independent shape
*For any* registered adapter and any valid `AgentInput`, the adapter's response stream yields objects matching the unified `AgentOutput` schema.
**Validates: Requirements 5.3**

### Property 17: Adapter errors are normalized
*For any* error thrown by an adapter implementation, the framework propagates an error of internal type `AdapterError` whose `cause` field references the original error.
**Validates: Requirements 5.4**

### Property 18: Configuration serialization round-trip
*For any* valid `AgentConfig[]` value `x`, `deserialize(serialize(x))` is structurally equal to `x`, and *for any* string `s` produced by `serialize`, `serialize(deserialize(s))` is equal to `s`.
**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 19: Invalid config strings are rejected
*For any* string that does not conform to the configuration JSON schema, `deserialize` throws a `SchemaValidationError` carrying the offending JSON path.
**Validates: Requirements 6.5**

### Property 20: Collaboration message round-trip
*For any* valid `SwarmMessage` value `m`, `parse(print(m))` is structurally equal to `m`, and the printed string contains all five required fields (`sender`, `receiver`, `session_id`, `kind`, `payload`).
**Validates: Requirements 7.1, 7.2, 7.3, 7.4**

### Property 21: Invalid message strings yield positioned errors
*For any* string that does not conform to the collaboration message grammar, `parse` returns a `ParseError` whose `position` field is a non-negative integer not exceeding the string length.
**Validates: Requirements 7.5**

### Property 22: Visualization model mirrors session state
*For any* Swarm Session state and the visualization model derived from it, the number of nodes equals the number of agents in the session, the number of edges equals the number of currently active message flows, and each node's color matches its agent's status mapping.
**Validates: Requirements 8.1, 8.2**

### Property 23: Message publication adds a particle to the visualization
*For any* `SwarmMessage` published on the bus while a session is active, the visualization model's particle list contains exactly one new particle whose `from` and `to` equal the message's `sender` and `receiver`.
**Validates: Requirements 8.3**

### Property 24: Idle mode when no active tasks exist
*For any* Swarm Session whose Task Nodes all have status in `{approved, unassigned}`, the visualization model's `mode` field equals `'idle'`.
**Validates: Requirements 8.4**

### Property 25: Delivery triggers exactly one distillation
*For any* Swarm Session transitioning to `delivered`, the Skill Engine's `distill` is invoked exactly once with that session as input.
**Validates: Requirements 9.1**

### Property 26: Distilled skills produce a valid SKILL.md
*For any* Swarm Session passed to `distill`, the returned `SkillManifest` references a folder that contains a `SKILL.md` file whose YAML frontmatter parses successfully and whose `name` and `description` fields are non-empty strings.
**Validates: Requirements 9.2**

### Property 27: Skill index is loaded before full skill bodies
*For any* Swarm Session in `created` or `decomposing` status and the prompt assembled for the Coordinator's first inference call, the prompt contains the Skill Index entries (name + description) for every skill, and contains zero full `SKILL.md` bodies.
**Validates: Requirements 9.3**

### Property 28: Selected skill bodies are injected on demand
*For any* Skill `sk` whose id is selected by the Coordinator after seeing the index, the next inference call's prompt contains the full `SKILL.md` body of `sk` exactly once, and the prompts of un-selected skills' bodies are not present.
**Validates: Requirements 9.4**

### Property 29: Bundled files are only read when referenced
*For any* SkillManifest load, no bundled file other than `SKILL.md` is read from disk unless the running prompt has explicitly requested it via `readBundledFile`.
**Validates: Requirements 9.5**

### Property 30: Skill folder serialization round-trip
*For any* valid `SkillManifest` value `sk`, `deserialize(serialize(sk))` is structurally equal to `sk`, and the serialized form contains a `SKILL.md` key whose value re-parses into the same `frontmatter` and `body`.
**Validates: Requirements 9.6**

### Property 31: Malformed skills are rejected
*For any* directory that either lacks `SKILL.md` or whose `SKILL.md` frontmatter is missing `name` or `description`, `SkillEngine.load` rejects with a `SkillLoadError` carrying the offending path.
**Validates: Requirements 9.7**

### Property 32: Bridge broadcasts agent list to peers
*For any* two clients connected to the same Bridge Server with the same account, after client A registers an agent the `onAgentList` callback on client B receives an updated list containing that agent.
**Validates: Requirements 10.2**

### Property 33: Remote adapters are interface-equivalent to local ones
*For any* agent reachable through Bridge Server routing, calling `sendMessage` and consuming `receiveResponse` produces values matching the same unified `AgentOutput` schema as a local agent.
**Validates: Requirements 10.3**

### Property 34: Bridge disconnect marks remote agents disconnected (edge case)
*For any* set of bridge-routed agents, when the Bridge Server connection drops, every such agent's status field becomes `disconnected` before any further dispatch is attempted.
**Validates: Requirements 10.4**

### Property 35: Module dependency graph respects the message-bus rule
*For any* pair of modules `(A, B)` drawn from `{orchestration, visualization, configuration, adapters, skills}` with `A != B`, the static dependency graph contains no direct import edge from `A` to `B`.
**Validates: Requirements 11.3**

### Property 36: New adapter files auto-register
*For any* file added to `src/adapters/` that default-exports a valid `AgentAdapter` factory, after registry initialization the adapter appears in `AdapterRegistry.list()` without changes to `orchestration` source files.
**Validates: Requirements 11.4**

## Error Handling

- **统一错误类型**：所有跨模块错误归一化为以下类型族：`AdapterError`、`ProtocolError`（含 `position`）、`SchemaValidationError`（含 `path`）、`BridgeError`、`OrchestrationError`。
- **失败任务重试**：`failed` 状态的 Task Node 在 Coordinator 决策下可重新转为 `assigned`，重试次数上限默认 3 次，超出后标记为 `failed_terminal` 并把错误并入交付物的"未解决问题"段。
- **Bridge 断连**：进入指数退避重连（1s, 2s, 4s，封顶 30s），断连期间所有 bridge-routed agent 状态置 `disconnected`，UI 显示横幅。
- **配置加载失败**：启动时 schema 校验失败则禁用对应 agent，并在配置面板高亮错误项；不阻断其他 agent 加载。
- **解析错误**：`parse` 永远不抛出、只返回 `ParseError`，调用方负责处理。
- **Mention 异常**：`bus.mention` 失败返回 `not_found`，UI 在输入框下方红字提示。

## Testing Strategy

### 总体策略

采用**单元测试 + 属性测试**双重覆盖：
- 单元测试覆盖具体示例、边界、错误条件，定位具体 bug。
- 属性测试覆盖上面 34 条 Correctness Property，验证全输入空间下的不变量。

二者互补：属性测试发现"未想到的反例"，单元测试守住"已知的回归"。

### 测试框架

- **单元测试**：`Vitest` —— Node 与 React 组件统一栈，配合 `@testing-library/react`。
- **属性测试**：`fast-check` —— TypeScript 生态最成熟的 PBT 库，原生支持 TS 类型生成器、shrinking、replay。

### 属性测试约束

- 每条属性测试**至少运行 100 次迭代**（通过 `fc.assert(prop, { numRuns: 100 })`），关键协议（Property 18, 20, 29 round-trip 三件套）提至 500 次。
- 每条属性测试 MUST 用以下注释精确标注其对应的设计文档属性：

```ts
// **Feature: agent-swarm-framework, Property 20: Collaboration message round-trip**
// Validates: Requirements 7.1, 7.2, 7.3, 7.4
test('parse(print(m)) === m', () => {
  fc.assert(fc.property(arbSwarmMessage, (m) => {
    expect(parse(print(m))).toEqual(m);
  }), { numRuns: 500 });
});
```

- 每条 Correctness Property 由**唯一一条**属性测试实现，避免重复覆盖造成误判。

### 智能体调用的处理

涉及 LLM 输出的属性（如 Property 2 拆解结构合法性、Property 8 审查决策二值性）使用 stub 适配器：构造一个内存 `StubAdapter`，按可配置策略返回响应。这样既能测试编排逻辑的不变量，又不依赖真实 API。

### 端到端冒烟

针对 Bridge 跨设备协作，提供一组基于 `ws-mock` 的端到端测试，启动两个客户端实例 + 一个 mock bridge，覆盖 Property 30、31、32。

### 模块依赖图校验

Property 33 用 `dependency-cruiser` 的 JS API 在测试中读取依赖图，按属性测试枚举所有模块对验证。

### 生成器策略

- `arbAgentName`：`@` + 字母数字下划线短串。
- `arbSessionId`：UUID v4。
- `arbAgentConfig`：覆盖空 plugin/skill 列表、长系统提示、Unicode 名称等边界。
- `arbSwarmMessage`：覆盖每种 `kind`、空 payload、深嵌 payload。
- `arbSwarmSession`：从随机 task 数（0..10）出发构建合法状态机轨迹。

---

## v2 Architecture Extensions (Path B)

渐进演进目标：保留 Electron 桌面 + 六模块 message-bus 边界，对齐 Multica（Runtime / 任务生命周期）与 Paperclip（Issue / Heartbeat / Activity）。

### 新增模块（非 peer 模块，不破坏 Property 35）

| 模块 | 职责 |
|------|------|
| `runtime` | RuntimeRegistry、ExecutionTracker、CLI→Runtime 映射 |
| `persistence` | SQLite/PGLite（Phase 2） |
| `scheduler` | Heartbeat / Autopilot 队列（Phase 2C） |

### Runtime 模型

```ts
interface RuntimeDescriptor {
  id: RuntimeId;
  label: string;
  hostId: string;       // 'local' | bridge peer
  platformKey: string;  // e.g. 'claude'
  status: 'online' | 'offline' | 'busy' | 'disconnected';
  version?: string;
  lastSeenAt: number;
  capabilities: string[];
}
```

Main 进程通过 `runtime:list` IPC 探测 PATH 上 CLI；Renderer 经 `runtime-bridge` 消费。

### Coordinator v2

首版真实协调者：**Claude Code CLI**（`buildClaudeCodeCoordinator`）。`resolveCoordinator()` 在 PATH 有 `claude` 时替换 stub；否则保留默认单任务协调者。

### Execution lifecycle (R5)

Multica 对齐的 task 事件经 `kind: status` 广播：

| 事件 | ExecutionStatus |
|------|-----------------|
| `task:queued` | queued |
| `task:dispatch` | claimed |
| `task:running` | running |
| `task:progress` | (stream chunk) |
| `task:completed` | completed |
| `task:failed` | failed |
| `task:cancelled` | cancelled |

`createExecutionService` + `cli-worker` 驱动完整链路；`ExecutionStream` UI 订阅 `task:progress`。

### WorkItem / Activity（Phase 2 预置类型）

`WorkItem` 映射 Paperclip Issue；`ActivityEvent` 映射持久化活动流。SwarmSession 仍为执行引擎单一可信源。
