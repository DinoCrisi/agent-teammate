/**
 * Local dev runner that avoids vite-plugin-electron's auto-spawn quirks.
 *
 *   1. Build src/main/index.ts and src/main/preload.ts with esbuild-via-tsc
 *      to dist/main/.
 *   2. Start `vite` (renderer) and wait until it prints a localhost URL.
 *   3. Spawn the Electron binary against dist/main/index.js with
 *      VITE_DEV_SERVER_URL pointing at the renderer.
 */
const cp = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const electronPath = require('electron');
const root = path.resolve(__dirname, '..');
const log = fs.createWriteStream(path.join(root, '.dev.log'), { flags: 'a' });
function logLine(s) {
  process.stdout.write(s);
  log.write(s);
}

function buildMain() {
  logLine('[dev] building main...\n');
  const tsc = path.join(root, 'node_modules', '.bin', 'tsc.cmd');
  const r = cp.spawnSync(tsc, ['-p', 'tsconfig.main.json'], {
    cwd: root,
    encoding: 'utf-8',
    shell: true,
  });
  if (r.stdout) logLine(r.stdout);
  if (r.stderr) logLine(r.stderr);
  if (r.error) logLine('[dev] tsc spawn error: ' + r.error.message + '\n');
  if (r.status !== 0) {
    logLine('[dev] tsc failed status=' + r.status + '\n');
    process.exit(r.status ?? 1);
  }
  // Mark dist/main as a CommonJS island so Electron loads it as CJS even though
  // the project root package.json declares "type": "module".
  fs.writeFileSync(
    path.join(root, 'dist', 'main', 'package.json'),
    JSON.stringify({ type: 'commonjs' }, null, 2),
  );
  // tsc.main emits to dist/{main,runtime,persistence,...}; treat all as CJS for Electron.
  fs.writeFileSync(
    path.join(root, 'dist', 'package.json'),
    JSON.stringify({ type: 'commonjs' }, null, 2),
  );
}

function startRenderer() {
  logLine('[dev] starting renderer (web config, no electron plugin)...\n');
  const vite = path.join(root, 'node_modules', '.bin', 'vite.cmd');
  const child = cp.spawn(vite, ['--config', 'vite.web.config.ts'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  });
  child.stdout.on('data', (d) => logLine(d.toString()));
  child.stderr.on('data', (d) => logLine(d.toString()));
  return child;
}

function waitForRendererUrl(rendererProc) {
  return new Promise((resolve) => {
    const onData = (chunk) => {
      const text = chunk.toString();
      const m = text.match(/Local:\s+\x1b\[\d+m([^\s\x1b]+)/) || text.match(/Local:\s+(http:\/\/[^\s]+)/);
      if (m) {
        rendererProc.stdout.off('data', onData);
        resolve(m[1].replace(/\/$/, ''));
      }
    };
    rendererProc.stdout.on('data', onData);
  });
}

function startElectron(url) {
  const env = { ...process.env, VITE_DEV_SERVER_URL: url };
  logLine('[dev] launching Electron desktop shell...\n');
  const child = cp.spawn(electronPath, [path.join(root, 'dist/main/index.js'), '--no-sandbox'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
    detached: false,
  });
  child.stdout.on('data', (d) => logLine('[electron] ' + d.toString()));
  child.stderr.on('data', (d) => logLine('[electron-err] ' + d.toString()));
  child.on('exit', (code) => {
    logLine('[dev] electron exited with code ' + code + '\n');
    process.exit(code ?? 0);
  });
  return child;
}

(async () => {
  buildMain();
  if (!fs.existsSync(path.join(root, 'dist/main/index.js'))) {
    logLine('[dev] dist/main/index.js missing after tsc\n');
    process.exit(1);
  }
  const renderer = startRenderer();
  const url = await waitForRendererUrl(renderer);
  logLine('[dev] renderer ready at ' + url + '\n');
  startElectron(url);
})();
