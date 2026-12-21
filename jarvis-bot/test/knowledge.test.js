'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('learning keeps actual task outcomes and project questions search only the chosen project', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-kb-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_PROJECTS = path.join(home, 'projects');
  process.env.KB_DIR = path.join(home, 'knowledge');
  process.env.OLLAMA_URL = 'http://localhost:11434';
  const kb = require('../knowledge');
  const dir = path.join(home, 'hub', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks.json'), JSON.stringify({ tasks: {
    T1: { id: 'T1', repo: 'server-hub', status: 'done', plan: 'long plan '.repeat(1600), summary: 'Verified queue behavior', doneBy: 'codex' },
    T2: { id: 'T2', repo: 'the-crease', status: 'done', result: 'Legacy video export result' },
    T3: { id: 'T3', repo: 'server-hub', status: 'failed', error: 'Worker was offline' },
  } }));
  t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    assert.ok(url.endsWith('/api/embed'));
    const { input } = JSON.parse(options.body);
    return { ok: true, json: async () => ({ embeddings: input.map(() => [1, 0]) }) };
  });
  for (const name of ['bridges-app','x3-discord-admin-ai']) {
    const project=path.join(process.env.KB_PROJECTS,name);
    fs.mkdirSync(path.join(project,'.git'),{recursive:true});
    fs.writeFileSync(path.join(project,'README.md'),name+' isolated project document');
    fs.writeFileSync(path.join(project,name==='bridges-app'?'COMPANY.md':'Bridges-notes.txt'),'document');
  }
  await kb.learn({ cards: false, log() {} });
  assert.doesNotMatch(await kb.contextFor('project document',50,0),/bridges-app isolated/);
  const catalog=kb.libraryCatalog();
  assert.equal(catalog.counts.bridges,undefined);
  assert.ok(catalog.counts.x3>0);
  assert.deepEqual(catalog.docs.x3,['README.md']);
  assert.deepEqual(kb.libraryMatches('isolated project',catalog.docs),{x3:['README.md']});
  assert.deepEqual(kb.libraryMatches('document',{bridges:['COMPANY.md'],x3:['Bridges-notes.txt']}),{});
  assert.deepEqual(kb.libraryMatches('isolated',{hub:['README.md']}),{});
  assert.deepEqual(kb.libraryMatches("x%' OR 1=1",catalog.docs),{});
  assert.doesNotMatch(JSON.stringify(catalog),/bridges|company|isolated project/i);
  const scoped=await kb.channelContext('project document','bridges-app');
  assert.match(scoped,/bridges-app isolated/);
  assert.doesNotMatch(scoped,/x3-discord|Legacy video/);
  const hub = await kb.contextFor('what happened?', 50, 0, 'server-hub');
  assert.match(hub, /Agent-reported outcome:\nVerified queue behavior/);
  assert.match(hub, /Recorded error:\nWorker was offline/);
  assert.doesNotMatch(hub, /Legacy video export/);
  assert.match(await kb.contextFor('what happened?', 50, 0), /Legacy video export result/);
  const reviews = path.join(home, 'hub/reviewer');
  fs.mkdirSync(reviews, { recursive: true });
  const entry = { review: { id: 'T7', head: 'a'.repeat(40), runId: 'abcdef123456', model: 'local',
    result: { verdict: 'issue', reason: 'Build started too early.' } }, rating: 'caught', note: 'Original owner note' };
  const file = path.join(reviews, 'feedback.json');
  fs.writeFileSync(file, JSON.stringify([entry]));
  await kb.learn({ cards: false, log() {} });
  assert.match(await kb.contextFor('queue lesson', 50, 0, 'server-hub'), /Owner rating: caught/);
  fs.writeFileSync(file, JSON.stringify([{ ...entry, rating: 'false-alarm', note: 'The callback checks approval.' }]));
  await kb.learn({ cards: false, log() {} });
  const revised = await kb.contextFor('queue lesson', 50, 0, 'server-hub');
  assert.match(revised, /Owner rating: false-alarm/);
  assert.doesNotMatch(revised, /Original owner note/);
  assert.doesNotMatch(await kb.contextFor('queue lesson', 50, 0, 'the-crease'), /Owner rating/);
});
