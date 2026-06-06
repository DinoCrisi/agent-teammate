const fs = require('node:fs');
const out = ['tsc.cmd: ' + fs.existsSync('node_modules/.bin/tsc.cmd'),
             'vite.cmd: ' + fs.existsSync('node_modules/.bin/vite.cmd'),
             'tsc: ' + fs.existsSync('node_modules/.bin/tsc'),
             'vite: ' + fs.existsSync('node_modules/.bin/vite')].join('\n');
fs.writeFileSync('.probe-bin.log', out);
