# agent-teammate

Electron desktop app for orchestrating heterogeneous AI agent swarms — Claude Code, Codex, OpenClaw, and Hermes — in a **Coordinator–Worker** topology with a unified React UI.

## Features

- **Multi-agent orchestration** — session lifecycle, task decomposition, dispatch, review, and delivery
- **Pluggable adapters** — one interface for Claude Code, Codex, OpenClaw, and Hermes CLI backends
- **Desktop shell** — island window, chat window, quick-ask overlay, and pin windows (Hermes-style UX)
- **Work management UI** — dashboard, issues board, projects, squads, skill store, and runtime monitoring
- **Skills pipeline** — skill indexing, matching, and distillation wired into the coordinator
- **Persistence** — sql.js-backed store for sessions, work items, and assistant threads

## Prerequisites

- **Node.js** 20+
- **npm** 9+
- At least one supported agent CLI installed and on `PATH` (e.g. `claude`, Codex, OpenClaw, or Hermes)

## Quick start

```bash
git clone https://github.com/DinoCrisi/agent-teammate.git
cd agent-teammate
npm install
npm run dev
```

Other useful commands:

| Command | Description |
| --- | --- |
| `npm run dev:web` | Renderer-only dev server (no Electron) |
| `npm run build` | Type-check + production bundle |
| `npm test` | Vitest unit/property tests |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run lint` | ESLint |
| `npm run lint:deps` | dependency-cruiser (enforces message-bus integration seam) |
| `npm run typecheck` | `tsc --noEmit` |

## Architecture

```
src/
  main/             Electron main process, IPC, window management, CLI bridges
  renderer/         React UI (dashboard, issues, assistant, Hermes shells)
  shared/           Cross-process domain types and stream parsers
  orchestration/    Session state machine — decompose, dispatch, review, finalize
  visualization/    Swarm canvas, particles, animations
  configuration/    Persona / API / skill / plugin storage
  message-bus/      In-process + bridge-routed messaging (the only integration seam)
  adapters/         AgentAdapter contract + per-platform implementations
  skills/           Skill distillation, matching, serialization
  persistence/      sql.js store and work-item mapping
  scheduler/        Task scheduling
  runtime/          Agent runtime registry and lifecycle
  daemon/           Headless agent daemon entry
```

**Integration rule:** modules talk through `message-bus` only — `dependency-cruiser` enforces this in CI/local lint.

Detailed product spec: `.kiro/specs/agent-swarm-framework/`

## Supported agent backends

| Backend | Adapter path |
| --- | --- |
| Claude Code | `src/adapters/impl/claude-code.ts` |
| Codex | `src/adapters/impl/codex.ts` |
| OpenClaw | `src/adapters/impl/openclaw.ts` |
| Hermes | `src/adapters/impl/hermes.ts` |

## License

MIT — see [LICENSE](LICENSE).
