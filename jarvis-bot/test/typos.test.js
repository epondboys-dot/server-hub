'use strict';
require('./isolate-home');
// Owner, Dec 8: "capapbilities" crashed ("ask is not a function") instead of running `capabilities`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { correct } = require('../typos');

test('misspelled read-only commands are read as the command', () => {
  assert.equal(correct('capapbilities'), 'capabilities');
  assert.equal(correct('Helath'), 'health');
  assert.equal(correct('trainnig'), 'training');
  assert.equal(correct('x3 shcedule'), 'x3 schedule');
  assert.equal(correct('bridges stauts'), 'bridges status');
  assert.equal(correct('memory audt'), 'memory audit');
});

test('never guesses exact commands, other text, ties, or anything that changes something', () => {
  for (const t of ['capabilities', 'what trades are open', 'hi', 'updat', 'upadte', 'merge pr 47', 'kill swich', 'imagin a cat', 'aprove T5', 'build sixes', 'push sixs'])
    assert.equal(correct(t), null, t);
  assert.equal(correct('upadte'), null, 'closer to update (which acts) than to updates: no guess');
});

test('the research check no longer hides the chat function', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'discord-bot.js'), 'utf8');
  assert.ok(!/const ask\s*=/.test(src), 'nothing named ask shadows async function ask()');
  assert.match(src, /async function ask\(/);
});
