'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Read file metadata only. Never run checkout code during planning or status checks.
function status(home) {
  const root = path.join(home,'projects','retro-game-platform');
  const files = [
    ['retro-test',path.join(home,'bin','retro-test'),fs.constants.X_OK],
    ['Retro checkout',path.join(root,'package.json')],
    ['Vite',path.join(root,'node_modules','vite','bin','vite.js')],
    ['Playwright',path.join(root,'node_modules','@playwright','test','cli.js')]
  ];
  const lines = files.map(([label,file,mode=fs.constants.R_OK])=>{
    try {
      fs.accessSync(file,mode);
      if (fs.statSync(file).isFile()) return label+' available';
    } catch {}
    return label+' missing or inaccessible';
  });
  return 'Retro setup: '+lines.join(', ')+'. Browser installation and launch still require a run.';
}
module.exports = {status};
