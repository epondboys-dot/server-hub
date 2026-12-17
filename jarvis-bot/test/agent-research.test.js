'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// A tiny project checkout on a fake Jarvis home, with one commit.
function project() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'research-'));
  const repo = path.join(home, 'projects', 'retro-game-platform');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'catalog.js'), 'export const SOURCE = "catalog.json";\nexport function load() { return fetch("/api/catalog"); }\n');
  fs.writeFileSync(path.join(repo, 'README.md'), '# Rewind Arcade\n');
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  g('init', '-q'); g('add', '-A'); g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'first');
  return home;
}

test('the local agent can list, search and read the project before answering', async () => {
  const home = project(), seen = [];
  const replies = ['GREP /api/catalog', 'READ src/catalog.js', 'ANSWER: The store loads games from GET /api/catalog in src/catalog.js.'];
  const post = async (cfg, body) => { seen.push(body.messages.at(-1).content); return { ok: true, json: async () => ({ message: { content: replies.shift() } }) }; };
  const w = require('../workplace-wiring').create({ cfg: { OLLAMA_MODEL: 'm' }, home, post, usageFile: path.join(home, 'u.jsonl') });
  const answer = await w.research({ system: 'You answer questions.', user: 'Question: how does the store load games?', lesson: { project: 'retro', repo: 'retro-game-platform' } });
  assert.equal(answer, 'The store loads games from GET /api/catalog in src/catalog.js.');
  assert.match(seen[1], /src\/catalog\.js:2:.*\/api\/catalog/, 'search results go back to the model');
  assert.match(seen[2], /^Result[\s\S]*1: export const SOURCE/m, 'file lines go back numbered');
  assert.deepEqual(w.research.last, ['GREP /api/catalog', 'READ src/catalog.js']);
});

test('research tools stay inside the project and read-only', () => {
  const home = project();
  const w = require('../workplace-wiring').create({ cfg: { OLLAMA_MODEL: 'm' }, home, post: async () => ({ ok: false }), usageFile: path.join(home, 'u.jsonl') });
  const at = w.where({ project: 'retro', repo: 'retro-game-platform' });
  assert.match(w.tool('LIST', '.', at), /README\.md\nsrc\/catalog\.js/);
  assert.equal(w.tool('READ', '../../etc/passwd', at), 'Not a file path.');
  assert.equal(w.tool('READ', '/etc/passwd', at), 'Not a file path.');
  assert.equal(w.tool('LIST', '../x', at), 'Not a folder name.');
  assert.equal(w.tool('GREP', 'nothing-like-this', at), 'No matches.');
  assert.equal(w.tool('RUN', 'rm -rf /', at), 'Unknown action.');
  assert.equal(w.where({ project: 'nope', repo: 'not-here' }), null);
});

test('actions are understood however the local model wraps them (Dec 16 test pass)', () => {
  const home = project();
  const w = require('../workplace-wiring').create({ cfg: { OLLAMA_MODEL: 'm' }, home, post: async () => ({ ok: false }), usageFile: path.join(home, 'u.jsonl') });
  for (const [said, verb, arg] of [['**READ** AGENTS.md', 'READ', 'AGENTS.md'], ['<READ>HANDOFF.md</READ>', 'READ', 'HANDOFF.md'],
    ['I need to look first.\nACTION: READ AGENTS.md', 'READ', 'AGENTS.md'], ['`GREP Feed error`', 'GREP', 'Feed error'], ['LIST control-center', 'LIST', 'control-center']]) {
    assert.deepEqual(w.parseStep(said), { verb, arg }, said);
  }
  assert.deepEqual(w.parseStep('**ANSWER:** Change src/a.js.'), { answer: 'Change src/a.js.' });
  assert.deepEqual(w.parseStep('Plan: change src/a.js and read the tests.'), { answer: 'Plan: change src/a.js and read the tests.' });
});
