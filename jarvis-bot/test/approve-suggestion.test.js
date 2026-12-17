'use strict';
require('./isolate-home');
// Dec 15 (owner): Jarvis posted a Retro plan ending "say go ahead with the retro plan", then refused that phrase
// because seven older Retro plans were waiting. "Confirm t68-t74 and t76" was then read as four merges plus a new plan.
const test = require('node:test');
const assert = require('node:assert/strict');
const tasks = require('../tasks');

const hours = h => new Date(Date.now() - h * 3600000).toISOString();
const plan = (n, created, extra = {}) => ({ id: 'T' + n, n, repo: 'retro-game-platform', profile: 'owner', channel: 'hq', kind: 'plan',
  status: 'planned', created, request: 'Retro request ' + n, plan: 'In short: step ' + n, ...extra });

function setup() {
  const state = tasks._test.state();
  state.tasks = {};
  for (const n of [68, 69, 70, 71, 72, 73, 74]) state.tasks['T' + n] = plan(n, hours(72 - n + 60));
  state.tasks.T76 = plan(76, hours(0.1));
  state.focus = { hq: 'retro-game-platform' };
  const received = [], answers = [];
  tasks._test.hooks.handle = async cmd => received.push(cmd);
  const ask = text => tasks.converse(text, 'owner', {}, s => answers.push(s), { ownerProfile: true, channel: 'hq' });
  return { state, received, answers, ask };
}

test('the plan Jarvis just posted is the one "go ahead with the retro plan" approves', async t => {
  const { received, answers, ask } = setup();
  t.after(() => { tasks._test.hooks.handle = null; });
  await ask('Go ahead with retro plan');
  assert.deepEqual(received, ['approve T76']);
  assert.match(answers[0], /^Going with \*\*T76\*\*, the Retro plan I just posted\. Older Retro plans still waiting: T68, T69, T70, T71, T72, T73, T74\. `dismiss T68 T69 T70 T71 T72 T73 T74` clears them/i);
});

test('plans made close together are still ambiguous', async t => {
  const { state, received, answers, ask } = setup();
  t.after(() => { tasks._test.hooks.handle = null; });
  state.tasks.T74.created = hours(0.2);
  await ask('go ahead with the retro plan');
  assert.deepEqual(received, []);
  assert.match(answers[0], /confirm the task number/);
});

test('"confirm" with several task numbers lists the plans instead of merging or re-planning', async t => {
  const { received, answers, ask } = setup();
  t.after(() => { tasks._test.hooks.handle = null; });
  await ask('Confirm T68 through T74 and T76.');
  assert.deepEqual(received, [], 'no merges, no new plan, no builds');
  assert.match(answers[0], /^Those are 8 separate plans\. Approving all of them would run 8 builds/);
  assert.match(answers[0], /- \*\*T68\*\* \(retro, \d+ d old\): Retro request 68/i);
  assert.match(answers[0], /- \*\*T76\*\* \(retro, under an hour old\)/i);
  assert.match(answers[0], /Say `approve T76` for the newest/);
  assert.match(answers[0], /`dismiss T68 T69 T70 T71 T72 T73 T74` clears the rest/);
});

test('"confirm" with one waiting plan approves it; finished tasks are named', async t => {
  const { state, received, answers, ask } = setup();
  t.after(() => { tasks._test.hooks.handle = null; });
  state.tasks.T70.status = 'done';
  await ask('confirm t76 and t70');
  assert.deepEqual(received, ['approve T76']);
  assert.match(answers[0], /T70 is done\./);
  received.length = 0;
  await ask('confirm T70');
  assert.deepEqual(received, []);
  assert.match(answers.at(-1), /T70 is done\. Nothing there is waiting for approval\./);
});

test('merging a plan that was never built says so; dismiss takes ranges', async t => {
  const { state } = setup();
  tasks._test.hooks.handle = null;
  const out = [];
  await tasks.handle('merge T68', 'owner', {}, s => out.push(s), { ownerProfile: true, channel: 'hq' });
  assert.match(out[0], /T68 is still a plan; nothing has been built.*`approve T68` builds it/);
  await tasks.handle('dismiss T68-T70', 'owner', {}, s => out.push(s), { ownerProfile: true, channel: 'hq' });
  assert.match(out.at(-1), /Dismissed T68, T69, T70/);
  assert.equal(state.tasks.T69.dismissed, true);
  assert.equal(state.tasks.T71.dismissed, undefined);
});
