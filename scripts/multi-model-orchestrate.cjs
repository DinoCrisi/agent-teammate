#!/usr/bin/env node
/**
 * Cross-platform multi-model orchestration (Codex/Claude backend + Gemini frontend).
 * Mirrors the /multi-workflow parallel phase without codeagent-wrapper.
 *
 * Usage:
 *   node scripts/multi-model-orchestrate.cjs analyze "Task description"
 *   node scripts/multi-model-orchestrate.cjs review --context path/to/plan.md
 *   node scripts/multi-model-orchestrate.cjs analyze "Task" --backend claude --frontend gemini
 *
 * Outputs land in .claude/multi-model/<phase>-<timestamp>/
 */

const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PROMPTS = path.join(__dirname, 'prompts');
const SESSIONS_FILE = path.join(ROOT, '.claude', 'multi-model-sessions.json');

const PHASES = {
  analyze: { backend: 'claude-analyzer.md', frontend: 'gemini-analyzer.md' },
  review: { backend: 'claude-reviewer.md', frontend: 'gemini-reviewer.md' },
};

function parseArgs(argv) {
  const args = [...argv];
  let phase = 'analyze';
  let task = '';
  let contextPath = null;
  let backend = process.env.ASF_MM_BACKEND || 'auto';
  let frontend = process.env.ASF_MM_FRONTEND || 'gemini';
  let geminiModel = process.env.ASF_MM_GEMINI_MODEL || 'gemini-2.5-pro';
  let outDir = null;

  while (args.length > 0) {
    const a = args[0];
    if (a === 'analyze' || a === 'review') {
      phase = a;
      args.shift();
      continue;
    }
    if (a === '--context' && args[1]) {
      contextPath = args[1];
      args.shift();
      args.shift();
      continue;
    }
    if (a === '--backend' && args[1]) {
      backend = args[1];
      args.shift();
      args.shift();
      continue;
    }
    if (a === '--frontend' && args[1]) {
      frontend = args[1];
      args.shift();
      args.shift();
      continue;
    }
    if (a === '--gemini-model' && args[1]) {
      geminiModel = args[1];
      args.shift();
      args.shift();
      continue;
    }
    if (a === '--out' && args[1]) {
      outDir = args[1];
      args.shift();
      args.shift();
      continue;
    }
    if (!a.startsWith('-') && task.length === 0) {
      task = a;
      args.shift();
      continue;
    }
    args.shift();
  }

  if (task.length === 0 && contextPath === null) {
    console.error(
      'Usage: node scripts/multi-model-orchestrate.cjs <analyze|review> "task" [--context file.md]',
    );
    process.exit(1);
  }

  return { phase, task, contextPath, backend, frontend, geminiModel, outDir };
}

function which(cmd) {
  try {
    const r = cp.spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      encoding: 'utf8',
      shell: true,
    });
    return r.status === 0 && r.stdout.trim().length > 0;
  } catch {
    return false;
  }
}

function resolveBackend(name) {
  if (name === 'claude' || (name === 'auto' && which('claude'))) {
    return { id: 'claude', cmd: 'claude', buildArgs: (prompt) => ['-p', prompt, '--output-format', 'text'] };
  }
  if (name === 'codex' || (name === 'auto' && which('codex'))) {
    return { id: 'codex', cmd: 'codex', buildArgs: (prompt) => ['exec', prompt] };
  }
  if (name === 'auto') {
    return {
      id: 'codex-npx',
      cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx',
      buildArgs: (prompt) => ['--yes', '@openai/codex', 'exec', prompt],
    };
  }
  throw new Error(`Backend "${name}" not available. Install claude or codex CLI.`);
}

function resolveFrontend(name, geminiModel) {
  if (name === 'gemini' && which('gemini')) {
    return {
      id: 'gemini',
      cmd: 'gemini',
      buildArgs: (prompt) => ['-p', prompt, '-m', geminiModel],
    };
  }
  if (name === 'claude' && which('claude')) {
    return {
      id: 'claude',
      cmd: 'claude',
      buildArgs: (prompt) => ['-p', prompt, '--output-format', 'text'],
    };
  }
  throw new Error(`Frontend "${name}" not available. Install gemini CLI (npm i -g @google/gemini-cli).`);
}

function readPrompt(fileName) {
  return fs.readFileSync(path.join(PROMPTS, fileName), 'utf8').trim();
}

function buildUserBlock(opts) {
  const { task, contextPath } = opts;
  let block = `<TASK>\nRequirement: ${task || '(see context file)'}\n`;
  if (contextPath) {
    const ctx = fs.readFileSync(path.resolve(ROOT, contextPath), 'utf8');
    block += `Context:\n${ctx}\n`;
  }
  block += '</TASK>\nOUTPUT: Markdown sections as specified in your role.';
  return block;
}

function runModel(label, runner, prompt) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const args = runner.buildArgs(prompt);
    console.error(`[multi-model] starting ${label} (${runner.id})…`);
    const child = cp.spawn(runner.cmd, args, {
      cwd: ROOT,
      shell: process.platform === 'win32',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      const ms = Date.now() - started;
      if (code !== 0) {
        reject(new Error(`${label} exited ${code}\n${stderr.slice(0, 2000)}`));
        return;
      }
      resolve({ label, backend: runner.id, ms, text: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function saveSessions(data) {
  fs.mkdirSync(path.dirname(SESSIONS_FILE), { recursive: true });
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const phaseCfg = PHASES[opts.phase];
  if (!phaseCfg) throw new Error(`Unknown phase: ${opts.phase}`);

  const backendRunner = resolveBackend(opts.backend);
  const frontendRunner = resolveFrontend(opts.frontend, opts.geminiModel);
  const userBlock = buildUserBlock(opts);

  const backendPrompt = `${readPrompt(phaseCfg.backend)}\n\n---\n\n${userBlock}`;
  const frontendPrompt = `${readPrompt(phaseCfg.frontend)}\n\n---\n\n${userBlock}`;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outRoot =
    opts.outDir ??
    path.join(ROOT, '.claude', 'multi-model', `${opts.phase}-${stamp}`);
  fs.mkdirSync(outRoot, { recursive: true });

  console.error(`[multi-model] phase=${opts.phase} out=${outRoot}`);

  const [backendRes, frontendRes] = await Promise.all([
    runModel('backend', backendRunner, backendPrompt),
    runModel('frontend', frontendRunner, frontendPrompt),
  ]);

  fs.writeFileSync(path.join(outRoot, 'backend.md'), backendRes.text + '\n');
  fs.writeFileSync(path.join(outRoot, 'frontend.md'), frontendRes.text + '\n');
  fs.writeFileSync(
    path.join(outRoot, 'meta.json'),
    JSON.stringify(
      {
        phase: opts.phase,
        task: opts.task,
        contextPath: opts.contextPath,
        backend: backendRes.backend,
        frontend: frontendRes.backend,
        timingsMs: { backend: backendRes.ms, frontend: frontendRes.ms },
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  saveSessions({
    lastPhase: opts.phase,
    lastOutDir: outRoot,
    backend: backendRes.backend,
    frontend: frontendRes.backend,
    updatedAt: new Date().toISOString(),
  });

  console.log(`\n# Multi-model ${opts.phase} complete\n`);
  console.log(`Output: ${outRoot}`);
  console.log(`\n## Backend (${backendRes.backend}, ${backendRes.ms}ms)\n`);
  console.log(backendRes.text.slice(0, 4000));
  if (backendRes.text.length > 4000) console.log('\n… (truncated, see backend.md)\n');
  console.log(`\n## Frontend (${frontendRes.backend}, ${frontendRes.ms}ms)\n`);
  console.log(frontendRes.text.slice(0, 4000));
  if (frontendRes.text.length > 4000) console.log('\n… (truncated, see frontend.md)\n');
}

main().catch((err) => {
  console.error('[multi-model] failed:', err.message || err);
  process.exit(1);
});
