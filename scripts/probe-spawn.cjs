const cp = require('node:child_process');
const fs = require('node:fs');
const electronPath = require('electron');
const log = fs.createWriteStream('.probe-spawn.log');
log.write('electron: ' + electronPath + '\n');
const child = cp.spawn(electronPath, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => log.write('OUT: ' + d.toString()));
child.stderr.on('data', (d) => log.write('ERR: ' + d.toString()));
child.on('exit', (code) => { log.write('exit: ' + code + '\n'); log.end(); });
