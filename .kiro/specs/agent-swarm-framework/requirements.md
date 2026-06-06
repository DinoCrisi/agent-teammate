# Requirements Document

## Introduction

智能体蜂群协作框架（Agent Swarm Framework）是一款基于 Electron 的桌面应用，目标是让用户通过一个统一的客户端调度多个异构智能体（Claude Code、Codex、OpenClaw、Hermes 等）共同完成复杂任务。系统采用"协调者—工作者"模式：用户提出需求后，协调者智能体（Coordinator Agent）拆解任务并按照各工作者的人设与能力派发子任务；工作者执行后回传产物，协调者审查并交付给用户。框架同时支持运行时 @ 对话干预、跨设备协作、成功流程自动提炼为可复用技能（Skill），并提供生动的可视化动效以直观展示蜂群协作状态。

参考架构：Kimi 多智能体蜂群（Coordinator + Worker 拓扑）、cc-haha（Claude Code 团队协作）、MiroFish、multica、paperclip。

## Glossary

- **Agent Swarm Framework (ASF)**：本系统的总称，特指本桌面应用及其后端协议。
- **Coordinator Agent (协调者)**：负责接收用户请求、拆解任务、分派子任务、审查产物的特殊智能体。
- **Worker Agent (工作者)**：执行具体子任务的智能体，由协调者派发任务。
- **Agent Adapter (适配器)**：将外部智能体平台（Claude Code、Codex、OpenClaw、Hermes 等）的协议适配为 ASF 内部统一接口的模块。
- **Persona (人设)**：智能体的角色定义，包含名称、专长描述、系统提示词与行为约束。
- **Skill (技能)**：遵循 Anthropic Agent Skills 规范的文件夹型能力包。包含一个根 `SKILL.md`（YAML frontmatter 含 `name`、`description`，正文为 Markdown 指令）以及可选的脚本、模板、参考资料等子文件。智能体启动时仅加载所有 Skill 的 `name` 与 `description` 作为索引（渐进式披露），命中后才读取 `SKILL.md` 正文，再按需读取捆绑文件。Skill 可在多个智能体之间共享，可携带可执行脚本，可由具备代码执行能力的智能体直接运行。
- **Plugin (插件)**：扩展智能体能力的外部工具（如 MCP 工具、Shell 命令封装等），与 Skill 的区别在于 Plugin 是被显式调用的可执行能力（注册到工具列表），Skill 是被模型自主决定何时启用的指令包。
- **Skill Distillation (技能提炼)**：将一次成功完成的 Swarm Session 流程产出为一个新的 Skill 文件夹（生成 `SKILL.md` 与必要附件）的过程。
- **Skill Index (技能索引)**：所有可用 Skill 的 `name` + `description` 摘要列表，供智能体在不读全文的前提下决定是否调用。
- **Swarm Session (蜂群会话)**：用户一次完整请求所触发的、从拆解到交付的全部协作过程。
- **Task Node (任务节点)**：会话内的一项子任务，包含 ID、所属父任务、负责人、状态、输入与产物。
- **Bridge Server (桥接服务器)**：用于跨设备同步智能体状态与消息的中继服务。
- **Mention Channel (@ 频道)**：用户在任务执行期间通过 @ 智能体名称发送追加指令的通信通道。
- **Skill Distillation (技能提炼)**：将一次成功完成的会话流程归纳为可复用 Skill 的过程。
- **Swarm Visualization (蜂群可视化)**：以图形与动效呈现协作拓扑、消息流与任务进度的 UI 模块。

## Requirements

### Requirement 1：用户请求的拆解与分派

**User Story:** 作为用户，我希望提交一个高层目标后由协调者自动拆解为子任务并派给合适的工作者，以便我无需手动管理任务分工。

#### Acceptance Criteria

1. WHEN 用户提交一个新的用户请求, THE Agent Swarm Framework SHALL 创建一个 Swarm Session 并为其生成唯一会话 ID。
2. WHEN 一个 Swarm Session 被创建, THE Coordinator Agent SHALL 输出一组 Task Node，每个 Task Node 包含目标描述、输入数据与建议负责人字段。
3. WHEN 协调者完成任务拆解, THE Agent Swarm Framework SHALL 依据每个 Task Node 的建议负责人字段与已注册 Worker Agent 的 Persona 匹配度选择执行者。
4. IF 没有任何已注册 Worker Agent 与某个 Task Node 的建议负责人匹配, THEN THE Agent Swarm Framework SHALL 将该 Task Node 标记为 unassigned 状态并通知用户。
5. WHEN 一个 Task Node 被分派给某个 Worker Agent, THE Agent Swarm Framework SHALL 将该 Task Node 状态更新为 assigned 并记录分派时间戳。

### Requirement 2：工作者执行与反馈回传

**User Story:** 作为协调者，我希望工作者完成子任务后将产物结构化地回传给我，以便我可以统一审查。

#### Acceptance Criteria

1. WHEN 一个 Worker Agent 接收到一个 Task Node, THE Worker Agent SHALL 将该 Task Node 状态更新为 in_progress。
2. WHEN 一个 Worker Agent 完成其 Task Node, THE Worker Agent SHALL 提交一个产物对象，该对象包含产物内容、执行日志、所用 token 数。
3. WHEN 一个 Worker Agent 提交产物, THE Agent Swarm Framework SHALL 将该 Task Node 状态更新为 submitted 并将产物路由至 Coordinator Agent。
4. IF 一个 Worker Agent 在执行过程中抛出错误, THEN THE Agent Swarm Framework SHALL 将该 Task Node 状态更新为 failed 并将错误信息附加到该 Task Node。

### Requirement 3：协调者审查与交付

**User Story:** 作为用户，我希望协调者在交付前对每个产物进行审查，避免不合格产物直接呈现给我。

#### Acceptance Criteria

1. WHEN 一个 Task Node 进入 submitted 状态, THE Coordinator Agent SHALL 对该 Task Node 的产物执行审查并输出 approved 或 rejected 决定。
2. IF 协调者输出 rejected 决定, THEN THE Agent Swarm Framework SHALL 将该 Task Node 状态重置为 assigned 并附加协调者反馈意见。
3. WHEN 一个 Swarm Session 中所有 Task Node 状态均为 approved, THE Coordinator Agent SHALL 生成一份汇总交付物并将 Swarm Session 状态更新为 delivered。
4. WHEN Swarm Session 状态变为 delivered, THE Agent Swarm Framework SHALL 在用户界面展示汇总交付物。

### Requirement 4：@ 对话实时干预

**User Story:** 作为用户，我希望在智能体工作过程中通过 @ 提及某个智能体追加需求或提供帮助，而不必等会话结束。

#### Acceptance Criteria

1. WHILE 一个 Swarm Session 处于非 delivered 状态, THE Agent Swarm Framework SHALL 在 UI 上提供一个 Mention Channel 输入框。
2. WHEN 用户在 Mention Channel 中提交一条以 @<AgentName> 开头的消息, THE Agent Swarm Framework SHALL 将该消息路由至名称为 AgentName 的智能体的输入队列。
3. WHEN 一条 @ 消息被路由至目标智能体, THE 目标智能体 SHALL 在其当前 Task Node 的下一个推理步骤前读取该消息。
4. IF Mention Channel 中提交的消息所引用的 AgentName 在当前 Swarm Session 中不存在, THEN THE Agent Swarm Framework SHALL 拒绝该消息并向用户返回未找到提示。

### Requirement 5：多平台智能体适配

**User Story:** 作为开发者，我希望能将 Claude Code、Codex、OpenClaw、Hermes 等不同平台的智能体接入框架并以统一方式调用，以便混合编排。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 定义一个 Agent Adapter 接口，该接口包含 send_message、receive_response、get_capabilities 三个方法。
2. WHERE 一个外部平台已被注册为受支持平台, THE Agent Swarm Framework SHALL 提供该平台对应的 Agent Adapter 实现。
3. WHEN 协调者通过 Agent Adapter 接口调用任意已注册的智能体, THE Agent Swarm Framework SHALL 在调用结果中返回与平台无关的统一响应结构。
4. IF 一个 Agent Adapter 在调用时返回非零错误码, THEN THE Agent Swarm Framework SHALL 将该错误归一化为内部错误类型并附加原始错误信息。

### Requirement 6：智能体配置与持久化

**User Story:** 作为用户，我希望为每个智能体单独配置 Persona、API、Skill、Plugin，并把配置持久化到磁盘，以便下次启动时恢复。

#### Acceptance Criteria

1. WHEN 用户在配置界面保存一个智能体的配置, THE Agent Swarm Framework SHALL 将该配置以 JSON 格式写入本地配置文件。
2. WHEN Agent Swarm Framework 启动, THE Agent Swarm Framework SHALL 读取本地配置文件并恢复全部智能体的 Persona、API、Skill、Plugin 设置。
3. THE Agent Swarm Framework SHALL 提供一个智能体配置序列化器，该序列化器对任意有效配置对象 x 满足 deserialize(serialize(x)) 在结构上等于 x。
4. THE Agent Swarm Framework SHALL 提供一个智能体配置反序列化器，该反序列化器对任意通过序列化器产出的字符串 s 满足 serialize(deserialize(s)) 等于 s。
5. IF 本地配置文件内容不符合配置 schema, THEN THE Agent Swarm Framework SHALL 拒绝加载该文件并向用户返回 schema 校验失败信息。

### Requirement 7：协作消息协议

**User Story:** 作为框架开发者，我希望智能体之间通过一个明确语法的消息协议通信，以便在跨设备、跨平台时保持互操作。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 定义一个协作消息语法，每条消息至少包含 sender、receiver、session_id、kind、payload 字段。
2. THE Agent Swarm Framework SHALL 提供一个协作消息解析器，将符合语法的字符串转换为消息对象。
3. THE Agent Swarm Framework SHALL 提供一个协作消息打印器（pretty printer），将消息对象转换为符合语法的字符串。
4. THE Agent Swarm Framework SHALL 满足：对任意有效消息对象 m，parse(print(m)) 等于 m。
5. IF 一条输入字符串不符合协作消息语法, THEN THE 协作消息解析器 SHALL 返回带有错误位置的解析错误。

### Requirement 8：蜂群协作可视化与动效

**User Story:** 作为用户，我希望以生动的动效直观看到当前哪些智能体正在工作、消息如何在它们之间流动，以便对协作状态有信心。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 在 UI 中渲染一个 Swarm Visualization 视图，节点表示智能体、连线表示当前活跃的消息流。
2. WHEN 一个 Task Node 状态发生变化, THE Swarm Visualization SHALL 在状态变化发生后的一帧内更新对应节点的视觉状态。
3. WHEN 一条协作消息从智能体 A 发送至智能体 B, THE Swarm Visualization SHALL 在 A 与 B 之间播放一个有向粒子动画。
4. WHILE 没有任何活跃任务, THE Swarm Visualization SHALL 进入空闲呼吸动画状态。

### Requirement 9：成功流程的技能提炼与复用

**User Story:** 作为用户，我希望框架自动把成功的协作流程保存为可复用的 Skill，让所有智能体在下次遇到类似任务时调用，从而节约 token 并实现自我进化。

#### Acceptance Criteria

1. WHEN 一个 Swarm Session 状态变为 delivered, THE Agent Swarm Framework SHALL 触发一次 Skill Distillation。
2. WHEN Skill Distillation 完成, THE Agent Swarm Framework SHALL 在 Skill 根目录下创建一个新的 Skill 文件夹，文件夹内包含一个 `SKILL.md` 文件，且该文件以 YAML frontmatter 起始，frontmatter 至少包含 `name` 与 `description` 两个非空字段，正文为 Markdown 指令。
3. WHEN 一个 Swarm Session 处于 created 或 decomposing 状态, THE Coordinator Agent SHALL 在向其上下文注入完整 Skill 内容前先注入 Skill Index（仅含 `name` 与 `description`）。
4. WHEN 协调者基于用户请求与 Skill Index 决定调用一个具体 Skill, THE Agent Swarm Framework SHALL 将该 Skill 的 `SKILL.md` 完整内容注入到该次调用所属的协调者上下文中。
5. WHEN 一个 Skill 的 `SKILL.md` 内容引用了同 Skill 文件夹中的附带文件, THE Agent Swarm Framework SHALL 仅在引用被实际触发时再读取该附带文件。
6. THE Agent Swarm Framework SHALL 提供一个 Skill 序列化器与反序列化器，将 Skill 文件夹与内存中的 Skill 描述对象相互转换，并对任意有效 Skill 描述对象 sk 满足 deserialize(serialize(sk)) 在结构上等于 sk。
7. IF 一个 Skill 文件夹缺少 `SKILL.md`，或 `SKILL.md` 的 frontmatter 缺少 `name` 或 `description`, THEN THE Agent Swarm Framework SHALL 拒绝加载该 Skill 并记录加载错误。

### Requirement 10：跨设备协作

**User Story:** 作为用户，我希望我的不同电脑上的智能体能通过一台中继服务器同时接入，让我在一个应用中调度多台机器上的 agent。

#### Acceptance Criteria

1. WHEN 用户在客户端启用跨设备模式并提供 Bridge Server 地址, THE Agent Swarm Framework SHALL 建立一条到 Bridge Server 的持久连接。
2. WHEN 一台设备成功连接 Bridge Server, THE Bridge Server SHALL 将该设备上注册的智能体清单广播给同一账号的其他在线客户端。
3. WHEN 协调者向一个跨设备智能体派发 Task Node, THE Agent Swarm Framework SHALL 将该 Task Node 通过 Bridge Server 路由到目标设备的客户端并以与本地智能体一致的接口收取产物。
4. IF Bridge Server 连接断开, THEN THE Agent Swarm Framework SHALL 在 5 秒内尝试重新连接并将所有跨设备智能体标记为 disconnected。

### Requirement 11：模块化前端架构

**User Story:** 作为开发者，我希望 Electron 前端按模块组织（编排、可视化、配置、消息总线、适配器层），以便独立维护与扩展。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 将前端代码按以下模块划分：orchestration、visualization、configuration、message-bus、adapters、skills。
2. THE Agent Swarm Framework SHALL 在每个模块的入口文件中显式导出该模块的公共 API。
3. THE Agent Swarm Framework SHALL 通过依赖图工具校验：除 message-bus 之外的任意两个模块之间不存在直接相互引用。
4. WHEN 一个新的 Agent Adapter 被添加到 adapters 模块, THE Agent Swarm Framework SHALL 通过适配器注册表自动暴露该适配器，无需修改 orchestration 模块代码。

### Requirement 12：Runtime 注册与探测（v2）

**User Story:** 作为用户，我希望在设置里看到本机可用的 agent CLI 运行时及其状态，以便知道任务会在哪里执行。

#### Acceptance Criteria

1. WHEN 应用启动或用户刷新 Runtimes 页, THE Agent Swarm Framework SHALL 探测 PATH 上已知 CLI 并注册为 RuntimeDescriptor。
2. WHEN 一个 CLI 在 PATH 上可用, THE RuntimeDescriptor SHALL 标记为 online 并记录 version（若可探测）。
3. WHEN 一个 CLI 不可用, THE RuntimeDescriptor SHALL 标记为 offline。
4. THE Coordinator Agent 首版 SHALL 使用 Claude Code CLI 作为推理后端（若可用）。

### Requirement 13：工作项持久化（v2 — Phase 2）

**User Story:** 作为用户，我希望任务/issue 在重启后仍存在，以便像 Multica/Paperclip 一样管理长期工作。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 将 WorkItem 持久化到本地数据库（SQLite/PGLite）。
2. WHEN 创建 Swarm Session, THE Agent Swarm Framework MAY 关联一个 WorkItem。
3. WHEN 应用重启, THE Agent Swarm Framework SHALL 恢复未完成的 WorkItem 与关联 Session 元数据。

### Requirement 14：活动审计（v2 — Phase 2）

**User Story:** 作为用户，我希望在仪表盘看到可审计的活动历史，而不是仅内存中的最近消息。

#### Acceptance Criteria

1. WHEN 会话/任务/审查状态变更, THE Agent Swarm Framework SHALL 追加 ActivityEvent 到持久化存储。
2. THE Dashboard Recent Activity SHALL 从 ActivityEvent 派生（可回退到 bus 内存流）。

### Requirement 15：心跳与自治调度（v2 — Phase 2C）

**User Story:** 作为用户，我希望 agent 按心跳或 cron 自动领取工作，参考 Paperclip Heartbeats。

#### Acceptance Criteria

1. THE Agent Swarm Framework SHALL 提供 DB-backed wakeup 队列。
2. WHEN 心跳触发, THE Agent Swarm Framework SHALL 执行 budget 预检、workspace 解析、skill 注入与 adapter 调用。
3. WHEN Autopilot cron 触发, THE Agent Swarm Framework SHALL 创建 WorkItem 并路由至指定 agent。
