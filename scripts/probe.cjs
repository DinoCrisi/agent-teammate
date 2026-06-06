const fs = require('node:fs');
let out = '';
try {
  out += 'electron path: ' + JSON.stringify(require('electron')) + '\n';
} catch (e) { out += 'electron require ERR: ' + e.message + '\n'; }
try {
  const fs2 = require('node:fs');
  out += 'exe exists: ' + fs2.existsSync('node_modules/electron/dist/electron.exe') + '\n';
} catch (e) { out += 'fs ERR: ' + e.message + '\n'; }
fs.writeFileSync('.probe.log', out);
