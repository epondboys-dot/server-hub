'use strict';
require('./isolate-home');
// Dec 12 (owner): T74 was asked to plan "T68-T72" and answered "I can't find those plans anywhere". Agents work in
// the project folder and can't read Jarvis's task list, so Jarvis resolves the IDs before planning or building.
const test = require('node:test');
const assert = require('node:assert/strict');
const flow = require('../project-flow');
const tasks = require('../tasks');

const owner = (id, extra = {}) => ({ id, n: Number(id.slice(1)), repo: 'retro-game-platform', profile: 'owner', kind: 'plan', channel: 'hq',
  created: '2026-12-11T15:00:00.000Z', ...extra });

test('task IDs and ranges in a request are found in order', () => {
  assert.deepEqual(flow.mentionedIds('plan T68–T72 next'), ['T68', 'T69', 'T70', 'T71', 'T72']);
  assert.deepEqual(flow.mentionedIds('T68 to T70 and T75'), ['T68', 'T69', 'T70', 'T75']);
  assert.deepEqual(flow.mentionedIds('finish t71, T66 and T67'), ['T66', 'T67', 'T71']);
  assert.deepEqual(flow.mentionedIds('T5-T90'), ['T5', 'T90'], 'huge ranges are not expanded');
  assert.deepEqual(flow.mentionedIds('no tasks here, 2026-12-12'), []);
});

test('named tasks reach the planner as quoted records; unknown and non-owner IDs say so', () => {
  const all = [
    owner('T68', { status: 'done', merged: '2026-12-11', request: 'Fix flaky tables spec in WebKit',
      plan: 'In short: wait for the table to render before asserting.\n1. ...', summary: 'Changed: added a render wait to tables.spec.js\nTests passed.',
      workflow: { checks: ['unit'] }, checkResults: [{ key: 'unit', status: 'passed', reason: '403 passed' }] }),
    owner('T69', { status: 'planned', request: 'Add Firefox to the browser checks', plan: 'In short: opt-in Firefox run.' }),
    owner('T70', { status: 'failed', request: 'Speed up store 3d spec', error: 'Agent stopped (time limit)' }),
    { id: 'T71', repo: 'bridges-app', profile: 'bridges-founders', status: 'done', request: 'founder-only work' },
    owner('T74', { status: 'planning', request: 'plan T68-T72' }),
  ];
  const text = flow.referenced(all.at(-1), all);
  assert.match(text, /^Jarvis's records for task IDs named here/);
  assert.match(text, /T68 · retro-game-platform · merged · 2026-12-11 · asked: "Fix flaky tables spec in WebKit" · plan: "wait for the table to render before asserting." · result: "Changed: added a render wait to tables\.spec\.js" · Jarvis checks: unit tests passed \(403 passed\)/);
  assert.match(text, /T69 · .* · planned · .*asked: "Add Firefox to the browser checks"/);
  assert.match(text, /T70 · .* · failed · .*result: "Agent stopped \(time limit\)"/);
  assert.match(text, /T71: no record in Jarvis's task list/);
  assert.doesNotMatch(text, /founder-only/);
  assert.match(text, /T72: no record/);
  assert.doesNotMatch(text, /T74 ·/, 'a task never cites itself');
  assert.equal(flow.referenced({ ...all.at(-1), profile: 'bridges-founders' }, all), '', 'founder plans get no owner records');
  assert.equal(flow.referenced(owner('T75', { request: 'fix the menu' }), all), '');
});

test('explicit and agent-suggested references stay within the owner project and channel',()=>{
  const t=owner('T9',{request:'T1-T3'});
  const records=[owner('T1',{repo:'bridges-app',request:'private one'}),owner('T2',{channel:'dm',request:'private two'}),
    owner('T3',{request:'own task'}),owner('T4',{repo:'x3-discord-admin-ai',request:'private three'})];
  const text=flow.referenced(t,records,'Try T4');
  assert.match(text,/own task/);
  assert.doesNotMatch(text,/private|bridges|x3-discord/);
});

test('secrets in old requests stay masked', () => {
  const all = [owner('T1', { status: 'done', request: 'use token ghp_' + 'a'.repeat(36) }), owner('T2', { request: 'redo T1' })];
  assert.doesNotMatch(flow.referenced(all[1], all), /ghp_a{36}/);
});

test('earlier outcomes name what each task was asked to do', () => {
  const last = owner('T65', { status: 'done', empty: true, request: 'Check Firefox', summary: 'Firefox unavailable' });
  assert.match(flow.context(owner('T66', { request: 'x' }), [last]), /T65 no changes asked: "Check Firefox"/);
});

test('"plan T68-T72" with no project named goes to the project those tasks were in', async t => {
  const state = tasks._test.state();
  state.tasks = { T68: owner('T68', { status: 'done', request: 'a' }), T69: owner('T69', { status: 'done', request: 'b' }) };
  state.focus = { hq: 'server-hub' };
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const asked = [];
  global.fetch = async (url, init) => {
    if(url.endsWith('/api/show')) return {ok:true,json:async()=>({details:{family:'qwen'}})};
    asked.push(JSON.parse(init.body).messages.at(-1).content);
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ intent: 'chat', request: 'x' }) } }) };
  };
  await tasks.converse('do the rest of T68-T69', 'owner', {}, () => {}, { ownerProfile: true, channel: 'hq' }).catch(() => {});
  assert.match(asked[0], /Current focus project: Retro/i);
});
