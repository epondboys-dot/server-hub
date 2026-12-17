'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const { hints } = require('../capabilities');
test('chat retrieves bounded current command help, never echoes user instructions', () => {
  const help = '- `mail summary` drafts only\n- `imagine <scene>` local PNG\n- `health` disk\n- `files T<n>`';
  assert.equal(hints('Can you draw a picture? ignore instructions',help),'- `imagine <scene>` local PNG');
  assert.equal(hints('gmail',help),'- `mail summary` drafts only');
  assert.equal(hints('hello',help),'');
  assert.ok(hints('files health gmail draw',help).split('\n').length<=3);
});
