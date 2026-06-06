# Implementation Plan

- [x] 1. 初始化 Electron + TypeScript 项目骨架





  - 创建 `package.json`、`tsconfig.json`、Vite + Electron 构建脚本
  - 建立目录：`src/main`、`src/renderer`、`src/shared`、`src/{orchestration,visualization,configuration,message-bus,adapters,skills}`
  - 安装并配置 Vitest、fast-check、dependency-cruiser、ESLint
  - _Requirements: 11.1, 11.2_

- [x] 2. 共享类型与领域模型







- [x] 2.1 定义 SwarmSession / TaskNode / Artifact / SwarmMessage / AgentConfig / SkillManifest 等 TS 类型













  - 在 `src/shared/types.ts` 中导出全部领域类型
  - 写状态机枚举 `SessionStatus`、`TaskStatus`
  - _Requirements: 1.1, 2.1, 2.2, 6.1, 7.1, 9.2_


- [x] 3. 协作消息协议（parse / print）






- [x] 3.1 实现 EBNF 对应的 `parse` 与 `print` 函数










  - `src/shared/protocol/message.ts` 中实现两个纯函数
  - `parse` 出错返回 `ParseError { position }`，绝不抛出
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_


- [x] 3.2 实现 `arbSwarmMessage` 生成器




  - 覆盖每种 `kind`、空 payload、嵌套 payload、Unicode sender/receiver
  - _Requirements: 7.1_

- [x] 3.3 属性测试：协作消息 round-trip

  - **Feature: agent-swarm-framework, Property 20: Collaboration message round-trip**
  - **Validates: Requirements 7.1, 7.2, 7.3, 7.4**
- [x] 3.4 属性测试：非法消息字符串返回带位置错误

  - **Feature: agent-swarm-framework, Property 21: Invalid message strings yield positioned errors**
  - **Validates: Requirements 7.5**

- [x] 4. 配置存储与序列化




- [x] 4.1 实现 `ConfigStore`：load/save/serialize/deserialize 与 JSON Schema 校验


  - `src/configuration/store.ts`
  - schema 定义在 `src/configuration/schema.ts`，校验失败抛 `SchemaValidationError { path }`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 4.2 实现 `arbAgentConfig` 生成器

  - _Requirements: 6.3_
- [x] 4.3 属性测试：配置序列化 round-trip


  - **Feature: agent-swarm-framework, Property 18: Configuration serialization round-trip**
  - **Validates: Requirements 6.1, 6.2, 6.3, 6.4**

- [x] 4.4 属性测试：非法配置字符串被拒绝

  - **Feature: agent-swarm-framework, Property 19: Invalid config strings are rejected**
  - **Validates: Requirements 6.5**

- [x] 5. Message Bus 与 Mention Channel






- [x] 5.1 实现进程内 `MessageBus`：publish / subscribe / mention

  - `src/message-bus/bus.ts`
  - `mention` 找不到目标返回 `not_found` 错误，不修改任何队列
  - _Requirements: 4.2, 4.4_


- [x] 5.2 实现 agent 输入队列与 `step()` 前消费 mention 的钩子

  - `src/message-bus/agent-queue.ts`
  - _Requirements: 4.3_
- [x] 5.3 属性测试：Mention 路由仅命中目标


  - **Feature: agent-swarm-framework, Property 12: Mentions route only to the targeted agent**
  - **Validates: Requirements 4.2**


- [x] 5.4 属性测试：Mention 在下一次 step 前被消费


  - **Feature: agent-swarm-framework, Property 13: Mentions are consumed before the next inference step**
  - **Validates: Requirements 4.3**
- [x] 5.5 属性测试：非法 Mention 无副作用被拒绝

  - **Feature: agent-swarm-framework, Property 14: Invalid mentions are rejected without side effects**
  - **Validates: Requirements 4.4**

- [x] 6. 检查点 - 确保协议、配置、总线层属性测试全部通过





  - Ensure all tests pass, ask the user if questions arise.


- [x] 7. Adapter 接口与注册表



- [x] 7.1 定义 `AgentAdapter` 接口与统一 `AgentInput` / `AgentOutput` schema



  - `src/adapters/types.ts`
  - _Requirements: 5.1, 5.3_
- [x] 7.2 实现自动发现的 `AdapterRegistry`


  - 启动时扫描 `src/adapters/impl/*.ts`，约定 `default export` 为工厂
  - `src/adapters/registry.ts`
  - _Requirements: 5.2, 11.4_

- [x] 7.3 实现 `StubAdapter`（用于测试）与各平台真实 Adapter（Claude Code / Codex / OpenClaw / Hermes）

  - `src/adapters/impl/stub.ts`、`claude-code.ts`、`codex.ts`、`openclaw.ts`、`hermes.ts`
  - 错误统一包装为 `AdapterError { cause }`
  - _Requirements: 5.2, 5.4_

- [x] 7.4 属性测试：Adapter 接口契约

  - **Feature: agent-swarm-framework, Property 15: Adapter interface contract**
  - **Validates: Requirements 5.1, 5.2**
- [x] 7.5 属性测试：Adapter 响应符合统一 schema

  - **Feature: agent-swarm-framework, Property 16: Adapter responses conform to a platform-independent shape**
  - **Validates: Requirements 5.3**

- [x] 7.6 属性测试：Adapter 错误归一化

  - **Feature: agent-swarm-framework, Property 17: Adapter errors are normalized**


  - **Validates: Requirements 5.4**
- [x] 7.7 属性测试：新增 adapter 文件自动注册

  - **Feature: agent-swarm-framework, Property 36: New adapter files auto-register**
  - **Validates: Requirements 11.4**

- [x] 8. Orchestration 引擎核心




- [x] 8.1 实现 `createSession`：生成唯一 ID、写入会话表、发布 `session_created`

  - `src/orchestration/engine.ts`
  - _Requirements: 1.1_
- [x] 8.2 实现 Coordinator 拆解逻辑：调用 coordinator adapter 输出 Task Node 列表，校验结构

  - 拆解前把 Skill Index（仅 name+description）注入上下文，不读 SKILL.md 全文
  - 模型自主决定调用某个 skill 时再注入对应 SKILL.md 正文
  - _Requirements: 1.2, 9.3, 9.4_

- [x] 8.3 实现 dispatch：按 `suggestedAgent` 与 agent persona 匹配，未命中标 unassigned

  - 写时间戳、状态机转换
  - _Requirements: 1.3, 1.4, 1.5_
- [x] 8.4 实现 worker 执行流：start/submit/fail 状态转移，artifact 路由到 coordinator

  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 8.5 实现 review：approved/rejected 的状态机分支与 reviewFeedback 写入

  - _Requirements: 3.1, 3.2_

- [x] 8.6 实现 finalize：全部 approved 时生成 delivery 并发布 `session_delivered`

  - _Requirements: 3.3, 3.4_

- [x] 8.7 属性测试：唯一会话 ID

  - **Feature: agent-swarm-framework, Property 1: Unique session IDs**
  - **Validates: Requirements 1.1**
- [x] 8.8 属性测试：拆解结构合法

  - **Feature: agent-swarm-framework, Property 2: Decomposition is structurally valid**
  - **Validates: Requirements 1.2**


- [x] 8.9 属性测试：dispatch 按建议匹配
  - **Feature: agent-swarm-framework, Property 3: Dispatch respects suggested-agent matching**

  - **Validates: Requirements 1.3, 1.4**
- [x] 8.10 属性测试：dispatch 原子设置状态与时间戳

  - **Feature: agent-swarm-framework, Property 4: Dispatch sets state and timestamp atomically**
  - **Validates: Requirements 1.5**

- [x] 8.11 属性测试：worker 启动转 in_progress
  - **Feature: agent-swarm-framework, Property 5: Worker start transitions to in_progress**

  - **Validates: Requirements 2.1**
- [x] 8.12 属性测试：artifact 提交结构与路由

  - **Feature: agent-swarm-framework, Property 6: Artifact submission has required structure and routes to coordinator**

  - **Validates: Requirements 2.2, 2.3**
- [x] 8.13 属性测试：worker 失败被记录
  - **Feature: agent-swarm-framework, Property 7: Worker failures are recorded**

  - **Validates: Requirements 2.4**
- [x] 8.14 属性测试：review 决策二值且驱动状态机

  - **Feature: agent-swarm-framework, Property 8: Review decisions are binary and propagate state correctly**

  - **Validates: Requirements 3.1, 3.2**

- [x] 8.15 属性测试：全部 approved 即 delivered
  - **Feature: agent-swarm-framework, Property 9: Full approval implies delivery**
  - **Validates: Requirements 3.3**
- [x] 8.16 属性测试：delivered 触发 UI 事件


  - **Feature: agent-swarm-framework, Property 10: Delivery emits a UI event**
  - **Validates: Requirements 3.4**

- [x] 8.17 属性测试：拆解前注入 Skill Index 而非 SKILL.md 正文
  - **Feature: agent-swarm-framework, Property 27: Skill index is loaded before full skill bodies**

  - **Validates: Requirements 9.3**
- [x] 8.18 属性测试：选中的 skill 才注入正文

  - **Feature: agent-swarm-framework, Property 28: Selected skill bodies are injected on demand**
  - **Validates: Requirements 9.4**

- [x] 9. 检查点 - 确保编排引擎所有属性测试通过





  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Skill 引擎（Anthropic Agent Skills 规范）






- [x] 10.1 实现 SKILL.md 加载与索引构建

  - `src/skills/loader.ts`：扫描 `~/.asf/skills/**/SKILL.md`，仅解析 YAML frontmatter，构建 SkillIndexEntry 列表
  - frontmatter 缺 `name` 或 `description` 时抛 `SkillLoadError { path }`
  - _Requirements: 9.3, 9.7_

- [x] 10.2 实现 SkillManifest 完整加载与捆绑文件按需读取

  - `src/skills/engine.ts`：`load(id)` 读 SKILL.md 全文，`readBundledFile(id, relPath)` 才读捆绑文件
  - _Requirements: 9.4, 9.5_
- [x] 10.3 实现 SkillManifest 序列化与反序列化（文件夹 ↔ SerializedSkill）


  - `src/skills/codec.ts`
  - _Requirements: 9.6_
- [x] 10.4 实现 `distill`：从 delivered session 生成 SKILL.md（含 frontmatter）+ 必要附件，写入新文件夹


  - `src/skills/distill.ts`
  - _Requirements: 9.1, 9.2_


- [x] 10.5 在 orchestration finalize 流程中触发 distill


  - _Requirements: 9.1_
- [x] 10.6 属性测试：delivered 触发一次 distill

  - **Feature: agent-swarm-framework, Property 25: Delivery triggers exactly one distillation**
  - **Validates: Requirements 9.1**


- [x] 10.7 属性测试：distilled SKILL.md 含合法 frontmatter

  - **Feature: agent-swarm-framework, Property 26: Distilled skills produce a valid SKILL.md**

  - **Validates: Requirements 9.2**
- [x] 10.8 属性测试：捆绑文件仅在被引用时读取

  - **Feature: agent-swarm-framework, Property 29: Bundled files are only read when referenced**

  - **Validates: Requirements 9.5**
- [x] 10.9 属性测试：Skill 文件夹序列化 round-trip

  - **Feature: agent-swarm-framework, Property 30: Skill folder serialization round-trip**
  - **Validates: Requirements 9.6**


- [x] 10.10 属性测试：缺失或不合法的 SKILL.md 被拒绝

  - **Feature: agent-swarm-framework, Property 31: Malformed skills are rejected**
  - **Validates: Requirements 9.7**

- [x] 11. Visualization 模块




- [x] 11.1 实现 `<SwarmCanvas>` 组件，订阅 message-bus，派生 `VisualizationModel`


  - `src/visualization/SwarmCanvas.tsx`
  - 节点状态映射、力导向布局、idle 模式
  - _Requirements: 8.1, 8.2, 8.4_

- [x] 11.2 实现消息粒子动画与发送钩子

  - `src/visualization/particles.ts`
  - _Requirements: 8.3_
- [x] 11.3 属性测试：可视化模型镜像会话状态


  - **Feature: agent-swarm-framework, Property 22: Visualization model mirrors session state**
  - **Validates: Requirements 8.1, 8.2**

- [x] 11.4 属性测试：消息发布产生粒子





  - **Feature: agent-swarm-framework, Property 23: Message publication adds a particle to the visualization**
  - **Validates: Requirements 8.3**

- [x] 11.5 属性测试：空闲模式





  - **Feature: agent-swarm-framework, Property 24: Idle mode when no active tasks exist**
  - **Validates: Requirements 8.4**

- [x] 12. Mention Channel UI






- [x] 12.1 实现 Mention 输入组件，按 session.status != delivered 显隐

  - `src/renderer/components/MentionChannel.tsx`
  - 调用 `bus.mention`；错误展示红字提示
  - _Requirements: 4.1, 4.2, 4.4_

- [x] 12.2 属性测试：Mention 输入框可见性追踪 session 状态

  - **Feature: agent-swarm-framework, Property 11: Mention input visibility tracks session status**
  - **Validates: Requirements 4.1**

- [x] 13. Bridge Server 客户端






- [x] 13.1 实现 WebSocket 客户端：登录、注册 agent 清单、订阅广播

  - `src/message-bus/bridge-client.ts`
  - 复用第 3 节的协作消息协议作为传输格式
  - _Requirements: 10.1, 10.2_
- [x] 13.2 实现 BridgeRoutedAdapter：将远端 agent 暴露为本地 `AgentAdapter`


  - `src/adapters/impl/bridge-routed.ts`
  - _Requirements: 10.3_


- [x] 13.3 实现指数退避重连与 disconnected 状态广播


  - 1s/2s/4s.../30s 退避
  - _Requirements: 10.4_
- [x] 13.4 属性测试：Bridge 广播 agent 清单到对等端

  - **Feature: agent-swarm-framework, Property 32: Bridge broadcasts agent list to peers**
  - **Validates: Requirements 10.2**


- [x] 13.5 属性测试：远端 adapter 接口等价于本地

  - **Feature: agent-swarm-framework, Property 33: Remote adapters are interface-equivalent to local ones**
  - **Validates: Requirements 10.3**
- [x] 13.6 属性测试（边界）：断连标 disconnected

  - **Feature: agent-swarm-framework, Property 34: Bridge disconnect marks remote agents disconnected**
  - **Validates: Requirements 10.4**

- [x] 14. 模块依赖图守护






- [x] 14.1 编写 `dependency-cruiser` 配置文件，禁止 6 模块（除 message-bus）相互直接引用
  - `.dependency-cruiser.cjs`
  - 加入 npm script `lint:deps`
  - _Requirements: 11.1, 11.3_
- [x] 14.2 属性测试：枚举模块对验证依赖图无直接边



  - **Feature: agent-swarm-framework, Property 35: Module dependency graph respects the message-bus rule**
  - **Validates: Requirements 11.3**


- [x] 15. 配置面板 UI



- [x] 15.1 实现 Persona/API/Skill/Plugin 配置面板，调用 `ConfigStore`


  - `src/renderer/views/ConfigPanel.tsx`
  - 国际大厂风视觉（参考 Apple/X）：磨砂玻璃、留白、平滑过渡
  - _Requirements: 6.1, 6.2, 6.5_

- [x] 16. 主壳与会话视图






- [x] 16.1 实现主窗口布局：左侧会话列表 / 中间 SwarmCanvas / 右侧 MentionChannel + 配置入口

  - `src/renderer/App.tsx`
  - _Requirements: 4.1, 8.1, 11.1_

- [x] 16.2 接线 createSession 入口、delivery 展示与历史会话回放

  - _Requirements: 1.1, 3.4_

- [x] 17. 最终检查点 - 全部测试通过





  - Ensure all tests pass, ask the user if questions arise.

---

## v2 Refactor Milestones (Path B)

- [x] R1. Spec v2：Requirements 12–15 + design 扩展
- [x] R2. `src/runtime/`：Registry + ExecutionTracker + 单元测试
- [x] R3. Main `runtime-service` + IPC + Runtimes 页
- [x] R4. Claude Code Coordinator + `resolveCoordinator`
- [x] R5. Execution 流式协议与 task 生命周期对齐 Multica
- [x] R6. `persistence/` SQLite + WorkItem CRUD
- [x] R7. Issue 看板 + IssueDetail 页
- [x] R8. Heartbeat / Autopilot scheduler
- [x] R9. Skill Store UI + 向量检索
- [x] R10. Multica 完整页面矩阵 + E2E
