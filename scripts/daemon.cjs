/**
 * Headless daemon launcher.
 *   1. Compiles main-process TS → dist/
 *   2. Loads and runs dist/main/daemon-entry.js
 * Usage: node scripts/daemon.cjs
 */

const cp = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..');

console.log('[daemon] Compiling…');
const tscResult = cp.spawnSync(
  'npx', ['tsc', '-p', path.join(root, 'tsconfig.main.json')],
  { cwd: root, shell: true, stdio: 'inherit' },
);
if (tscResult.status !== 0) {
  console.error('[daemon] TS compilation failed.');
  process.exit(1);
}

const entry = path.join(root, 'dist', 'main', 'daemon-entry.js');
if (!fs.existsSync(entry)) {
  console.error('[daemon] dist/main/daemon-entry.js not found.');
  process.exit(1);
}

console.log('[daemon] Launching…');
const proc = cp.fork(entry, [], { cwd: root, stdio: 'inherit', env: process.env });
proc.on('exit', (code) => { process.exit(code ?? 0); });
