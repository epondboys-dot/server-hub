'use strict';
require('./isolate-home');
// Owner, Dec 8: full spelling/grammar help, shown as "Reading that as: …", kept for the local model to learn from.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('shows real spelling/grammar fixes, not rewordings', () => {
  const s = require('../spelling');
  assert.equal(s.check('waht trades r opne', 'what trades are open'), 'what trades are open');
  assert.equal(s.check('hows the batery doin', "how's the battery doing"), "how's the battery doing");
  assert.equal(s.check('plan sixes fix the goalie clear', 'plan sixes fix the goalie clear'), null, 'nothing to fix');
  assert.equal(s.check('What trades are open?', 'what trades are open'), null, 'case/punctuation only');
  assert.equal(s.check('check stuff', 'show me the live trading desk report with all open positions and P&L'), null, 'a rewording, not a fix');
  assert.equal(s.check('x', ''), null);
  assert.match(s.line('what trades are open'), /^-# Reading that as: "what trades are open"$/);
  assert.ok(!s.line('a `b` *c*').includes('`'), 'no markdown breaks the line');
});

test('pairs are kept for training, never Bridges or secrets, and show up as spelling examples', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spell-'));
  process.env.TRAINING_DIR = path.join(dir, 'training');
  const file = path.join(dir, 'spelling.jsonl');
  const s = require('../spelling');
  assert.equal(s.record('waht trades r opne', 'what trades are open', 'router', file), true);
  assert.equal(s.record('chek bridges status', 'check bridges status', 'router', file), false, 'Bridges never kept');
  assert.equal(s.record('token=abcdefgh12345678', 'token=abcdefgh12345678', 'router', file), false, 'secrets never kept');
  assert.equal(s.record('waht trades r opne', 'what trades are open', 'router', file), true);
  assert.equal(s.record('x3 scheduel','x3 schedule','router',file),false);
  assert.equal(s.record('typo','[masked]','router',file),false);
  fs.appendFileSync(file,JSON.stringify({typed:'x3 old',corrected:'x3 old'})+'\n');
  assert.equal(s.load(file).length, 1, 'repeats collapse to one example');
  assert.equal(s.load(file)[0].corrected, 'what trades are open');
});
