'use strict';
require('./isolate-home');
// Owner, Dec 2: the local model learns how the agents work and how the owner talks, so it can become the brain.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('learn writes an agents playbook from how tasks went, agent switches, usage and owner phrasing', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-playbook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_PROJECTS = path.join(home, 'projects');
  process.env.KB_DIR = path.join(home, 'knowledge');
  process.env.OLLAMA_URL = 'http://localhost:11434';
  delete require.cache[require.resolve('../knowledge')];
  const kb = require('../knowledge');
  fs.mkdirSync(path.join(home, 'hub', 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(home, 'hub', 'tasks', 'tasks.json'), JSON.stringify({ tasks: {
    T50: { id: 'T50', repo: 'lax-sixes', kind: 'plan', status: 'done', agent: 'codex', doneBy: 'codex', model: 'gpt-6-astra, high effort', tier: 'top', machine: 'pa-pc',
      request: 'fix the goalie clear', plan: 'In short: tune the clear', summary: 'Changed the clear timing', files: ['Source/Goalie.cpp'], merged: true },
    T51: { id: 'T51', repo: 'retro-game-platform', kind: 'plan', status: 'planned', agent: 'claude', doneBy: 'codex', request: 'add a leaderboard',
      plan: 'In short: plan', switches: [{ from: 'claude', to: 'codex', why: 'hung to the time limit' }] },
  } }));
  fs.writeFileSync(path.join(home, 'hub', 'phrases.json'), JSON.stringify([{ text: 'whats cooking on sixes', route: { intent: 'look', project: 'lax-sixes' } }]));
  fs.writeFileSync(path.join(home, 'hub', 'usage.jsonl'), JSON.stringify({ at: new Date().toISOString(), agent: 'codex', model: 'gpt-6-astra', kind: 'plan', repo: 'lax-sixes', machine: 'pa-pc', ms: 240000 }) + '\n');
  let pb = null;
  t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const body = JSON.parse(options.body);
    if (url.endsWith('/api/chat')) { const c = body.messages.at(-1).content; if (/write your playbook/.test(c)) pb = c; return { ok: true, json: async () => ({ message: { content: '## Who does what\nCodex on Sixes.' } }) }; }
    return { ok: true, json: async () => ({ embeddings: body.input.map(() => [1, 0]) }) };
  });
  await kb.learn({ cards: true, log() {} });
  assert.ok(pb, 'playbook prompt sent');
  assert.match(pb, /Files changed: Source\/Goalie\.cpp/);
  assert.match(pb, /Outcome: merged into main by the owner/);
  assert.match(pb, /Agent switches: claude -> codex \(hung to the time limit\)/);
  assert.match(pb, /"whats cooking on sixes" means look on lax-sixes/);
  assert.match(pb, /codex · gpt-6-astra · plan · lax-sixes · pa-pc: 1 run\(s\), about 4 min each/);
  assert.match(kb.playbook(), /Jarvis agents playbook[\s\S]*Codex on Sixes/);
  const hits = await kb.search('who does what', 20);
  assert.ok(hits.some(h => /agents-playbook/.test(h.source)), 'playbook is searchable');
});
