'use strict';
// Dec 8 (owner): `reload` restarts Jarvis so edits to his settings file or channels file take effect
// (`update` only restarts when there is new code). Checks both files first, so a typo can't lock him out.
const fs = require('node:fs');
const path = require('node:path');
const rules = require('./channel-rules');

function check(home, envFile, ownerChannel) {
  let text;
  try { text = fs.readFileSync(envFile, 'utf8'); } catch { return 'Settings file not readable. Nothing restarted.'; }
  const has = k => new RegExp('^\\s*' + k + '\\s*=\\s*\\S', 'm').test(text);
  if (!has('DISCORD_BOT_TOKEN') || !has('OWNER_DISCORD_ID')) return 'Settings file is missing DISCORD_BOT_TOKEN or OWNER_DISCORD_ID. Nothing restarted.';
  const file = path.join(home, '.jarvis-channels.json');
  if (fs.existsSync(file) && rules.load(file, ownerChannel, () => {}) === null)
    return 'Channels file is invalid (check the JSON, commas, and that it is owned by jarvis with mode 600). Nothing restarted.';
  return null;
}
module.exports = { check };
