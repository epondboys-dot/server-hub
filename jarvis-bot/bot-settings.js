'use strict';
const fs = require('node:fs');

function loadEnv(file, {required=false} = {}) {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (required) throw Error(`Cannot load Jarvis settings (${e.code || "read error"})`);
    console.error(`Config file not readable: ${file} (${e.code || e.message})`);
    return out;
  }
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (v !== '') out[m[1]] = v;
  }
  return out;
}

module.exports = {loadEnv};
