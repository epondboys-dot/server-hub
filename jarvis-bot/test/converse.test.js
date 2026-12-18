require('./isolate-home');
// Phone phrases Jarvis must handle without guessing: "go" with several plans waiting, "push it" after switching
// projects, and "no, I meant <project>". Runs against a throwaway home folder, a fake local router (Ollama) answer
// and a stand-in for handle(), and records what Jarvis replies. Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-'));
process.env.HOME = home; // before tasks.js reads os.homedir() (Mac/Linux)
process.env.USERPROFILE = home; // Windows reads the home folder from USERPROFILE
const tasks = require('../tasks');
const { hooks, state } = tasks._test;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

let route = null; // what the fake router answers next
let requests = [];
global.fetch = async (url, options) => {
  if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
  requests.push(JSON.parse(options.body));
  return { ok: true, json: async () => ({ message: { content: JSON.stringify(route || { intent: 'chat' }) } }) };
};

let n = 100, chan = 0;
function setup() {
  const s = state();
  s.tasks = {}; s.next = 100; s.focus = {};
  const calls = [], replies = [];
  hooks.handle = async (cmd) => { calls.push(cmd); };
  const channel = `c${++chan}`;
  const reply = async (m) => { replies.push(String(m)); };
  const say = (text) => tasks.converse(text, 'owner', {}, reply, { channel, history: [] });
  const add = (repo, status, extra = {}) => {
    const id = `T${++n}`;
    s.tasks[id] = { id, n, repo, status, channel, request: `work ${id}`, plan: `plan ${id}`, created: new Date().toISOString(), ...extra };
    return s.tasks[id];
  };
  return { s, calls, replies, channel, say, add };
}

// ---- "go" ----
test('owner routing catches project drift and refusals before learning or starting work',async()=>{
  const {calls,replies,channel,s,add}=setup();
  const say=text=>tasks.converse(text,'owner',{},async m=>replies.push(m),{channel,ownerProfile:true,history:[]});
  route={intent:'work',project:'sixes',request:'wrong work'};
  for(const t of ['Do not merge anything','No thanks','fix the menu in retro','fix the form in Bridges test copy']) await say(t);
  assert.deepEqual(calls,[]);
  assert.equal(s.focus[channel],undefined);
  route={intent:'look',project:'sixes',request:'wrong question'};
  await say('Where is the menu in Retro?');
  assert.deepEqual(calls,['look retro Where is the menu in Retro?']);
  add('lax-sixes','done',{profile:'owner'});
  await say('push it');
  assert.match(replies.at(-1),/outside the current project/);
  assert.equal(calls.length,1);
  route=null;
});
test('owner reports bypass a bad model and never execute padded follow-ups',async()=>{
  const {channel,calls}=setup();
  const actions=Object.fromEntries(['machine_health','machine_recovery','sixes_status'].map(k=>[k,{run:async()=>calls.push(k)}]));
  route={intent:'work',project:'retro'};
  const before=requests.length;
  for(const t of ["How's the battery?",'Did the PA PC reboot?',"What's new with Sixes?"])
    await tasks.converse(t,'owner',{},async()=>{},{channel,ownerProfile:true,actions,history:[]});
  assert.deepEqual(calls,['machine_health','machine_recovery','sixes_status']);
  assert.equal(requests.length,before);
  route=null;
});
test('a project clarification belongs only to the original speaker',async()=>{
  const {channel,calls}=setup();
  const say=(text,userId)=>tasks.converse(text,'owner',{},async()=>{},{channel,userId,ownerProfile:true,history:[]});
  route={intent:'work',request:'fix the menu'};
  await say('fix the menu','a');
  route={intent:'chat'};
  await say('retro','b');
  assert.deepEqual(calls,[]);
  await say('hub','a');
  assert.deepEqual(calls,['plan hub fix the menu']);
  route=null;
});
test('dismissed plans and finished tasks are not implicit targets; restoring a plan makes it eligible again', async () => {
  const { say, calls, replies, add, channel } = setup();
  const plan = add('server-hub', 'planned', { dismissed: true });
  add('server-hub', 'done', { dismissed: true });
  add('server-hub', 'done', { pushed: true, dismissed: true });
  add('server-hub', 'done', { pushed: true, channel: 'another-channel' });
  await say('go'); await say('push it'); await say('merge it');
  assert.deepEqual(calls, []);
  hooks.handle = null;
  await tasks.handle('restore ' + plan.id, 'owner', {}, async m => replies.push(m), { channel });
  hooks.handle = async cmd => { calls.push(cmd); };
  await say('go');
  assert.deepEqual(calls, ['approve ' + plan.id]);
});

test('merge it asks when two pushed tasks in the channel could be intended', async () => {
  const { say, calls, replies, add } = setup();
  const a = add('server-hub', 'done', { pushed: true }), b = add('retro-game-platform', 'done', { pushed: true });
  await say('merge it');
  assert.deepEqual(calls, []);
  assert.ok(replies.at(-1).includes(a.id) && replies.at(-1).includes(b.id));
});
test('"go" with two plans waiting asks which one and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  const a = add('the-crease', 'planned'), b = add('retro-game-platform', 'planned');
  route = { intent: 'chat' };
  await say('go');
  assert.deepStrictEqual(calls, [], 'nothing should be approved');
  const r = replies.join('\n');
  assert.match(r, /Which one/);
  assert.ok(r.includes(`${a.id} (crease)`) && r.includes(`${b.id} (retro)`), r);
  assert.match(r, /approve T<n>/);
});

test('"go, and then ..." with two plans waiting asks which one and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  add('the-crease', 'planned'); add('retro-game-platform', 'planned');
  route = { intent: 'chat' };
  await say('go and then look at the desk');
  assert.ok(!calls.some(c => /^approve /.test(c)), `approved: ${calls}`);
  assert.match(replies.join('\n'), /Which one/);
});

test('"go" with one plan 8 hours old and one new still asks which one and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  const old = add('the-crease', 'planned', { created: new Date(Date.now() - 8 * 3600 * 1000).toISOString() });
  const fresh = add('retro-game-platform', 'planned');
  route = { intent: 'chat' };
  await say('go');
  assert.deepStrictEqual(calls, [], `approved: ${calls}`);
  const r = replies.join('\n');
  assert.match(r, /Which one/);
  assert.ok(r.includes(old.id) && r.includes(fresh.id), r);
});

test('"go" with only one plan, 8 hours old, shows its number and how to approve it, and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  const old = add('the-crease', 'planned', { created: new Date(Date.now() - 8 * 3600 * 1000).toISOString() });
  route = { intent: 'chat' };
  await say('go');
  assert.deepStrictEqual(calls, [], `approved: ${calls}`);
  const r = replies.join('\n');
  assert.ok(r.includes(`${old.id} (crease) has been waiting for 8 hours`), r);
  assert.ok(r.includes(`approve ${old.id}`), r);
  assert.doesNotMatch(r, /Nothing is waiting/);
});

test('clear case: "go" with one plan waiting approves it', async () => {
  const { calls, say, add } = setup();
  const a = add('the-crease', 'planned');
  await say('go');
  assert.deepStrictEqual(calls, [`approve ${a.id}`]);
});

// ---- "push it" ----
test('"push it" after switching projects asks which task instead of pushing', async () => {
  const { s, calls, replies, channel, say, add } = setup();
  const retro = add('retro-game-platform', 'done');
  add('server-hub', 'done', { pushed: new Date().toISOString() }); // newest, but already pushed
  s.focus[channel] = 'ai-daytrading-bot'; // the owner moved on to trading
  await say('push it');
  assert.deepStrictEqual(calls, [], `pushed: ${calls}`);
  const r = replies.join('\n');
  assert.match(r, /Which/);
  assert.ok(r.includes(retro.id), r);
});

test('"push it" with two unpushed finished tasks asks which one', async () => {
  const { s, calls, replies, channel, say, add } = setup();
  const a = add('retro-game-platform', 'done'), b = add('server-hub', 'done');
  s.focus[channel] = 'server-hub';
  await say('push it');
  assert.deepStrictEqual(calls, []);
  const r = replies.join('\n');
  assert.ok(r.includes(a.id) && r.includes(b.id), r);
});

test('"push it" never picks an already pushed task', async () => {
  const { s, calls, say, add } = setup();
  const a = add('server-hub', 'done');
  add('server-hub', 'done', { pushed: new Date().toISOString() });
  await say('push it');
  assert.deepStrictEqual(calls, [`push ${a.id}`]);
});

test('clear case: "push it" with one finished task in the current project pushes it', async () => {
  const { s, calls, channel, say, add } = setup();
  const a = add('server-hub', 'done');
  s.focus[channel] = 'server-hub';
  await say('push it');
  assert.deepStrictEqual(calls, [`push ${a.id}`]);
});

// ---- "no, I meant Crease" ----
test('"no, I meant Crease" keeps the original request and agent choice and drops the wrong plan', async () => {
  const { s, calls, say, add } = setup();
  // Like the real plan command, the stand-in records the task it made on the message it came from (ctx.origin).
  hooks.handle = async (cmd, a, c, r, ctx) => { calls.push(cmd); if (/^plan retro /.test(cmd)) { const t = add('retro-game-platform', 'planned', { request: cmd.slice(11) }); if (ctx && ctx.origin) ctx.origin.tasks.push(t.id); } };
  route = { intent: 'work', project: 'retro', request: 'fix the slow highlight export', corrects_previous: false };
  await say('fix the slow highlight export using Codex');
  const wrong = Object.values(s.tasks).find(t => t.repo === 'retro-game-platform');
  assert.ok(wrong, 'the first message planned on retro');
  route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
  await say('no, I meant Crease');
  const last = calls[calls.length - 1];
  assert.match(last, /^plan crease /);
  assert.match(last, /fix the slow highlight export/);
  assert.match(last, /using Codex/i);
  assert.doesNotMatch(last, /I meant/);
  assert.strictEqual(wrong.status, 'superseded', 'the retro plan should no longer wait for a go');
});

test('"no, I meant Crease" drops only the plan that request made, not another waiting Retro plan', async () => {
  const { calls, replies, say, add } = setup();
  const older =add('retro-game-platform', 'planned', { created: new Date(Date.now() - 3600 * 1000).toISOString(), request: 'add a pause menu' });
  let wrong = null;
  hooks.handle = async (cmd, a, c, r, ctx) => {
    calls.push(cmd);
    if (/^plan retro /.test(cmd)) {
      wrong = add('retro-game-platform', 'planned', { request: cmd.slice(11) });
      if (ctx && ctx.origin) ctx.origin.tasks.push(wrong.id);
      // Meanwhile the earlier pause-menu request, queued behind it, finishes planning: newer number, older request.
      older.n = wrong.n + 1; older.created = new Date().toISOString();
    }
  };
  route = { intent: 'work', project: 'retro', request: 'trim the highlight export', corrects_previous: false };
  await say('trim the highlight export');
  route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
  await say('no, I meant Crease');
  assert.ok(wrong, 'the first message planned on retro');
  assert.strictEqual(wrong.status, 'superseded', 'the plan made by the corrected request is dropped');
  assert.strictEqual(older.status, 'planned', 'the other Retro plan still waits for a go');
  assert.match(replies.join('\n'), new RegExp(`Dropped ${wrong.id}\\b`));
  assert.match(calls[calls.length - 1], /^plan crease trim the highlight export/);
});

test('"no, I meant Crease" asks and drops nothing when it cannot tell which plan the request made', async () => {
  const { calls, replies, say, add } = setup();
  let a = null, b = null;
  // The request's plan isn't recorded on the message (e.g. it came in another way), and two Retro plans wait.
  hooks.handle = async (cmd) => { calls.push(cmd); if (/^plan retro /.test(cmd)) { a = add('retro-game-platform', 'planned'); b = add('retro-game-platform', 'planned'); } };
  // (Wording differs from the tests above: a correction teaches Jarvis the phrase, which would skip the router.)
  route = { intent: 'work', project: 'retro', request: 'make the highlight export faster', corrects_previous: false };
  await say('make the highlight export faster');
  route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
  await say('no, I meant Crease');
  assert.ok(a && b, 'the first message planned on retro');
  assert.strictEqual(a.status, 'planned');
  assert.strictEqual(b.status, 'planned');
  const r = replies.join('\n');
  assert.doesNotMatch(r, /Dropped/);
  assert.match(r, new RegExp(`Which plan should I drop: ${a.id} or ${b.id}\\? Say \`discard T<n>\``));
  assert.match(calls[calls.length - 1], /^plan crease make the highlight export faster/, 'the Crease plan is still made');
});

test('"no, I meant Crease" after the Retro task already finished says so, leaves it alone, and never says discard', async () => {
  const { calls, replies, say, add } = setup();
  let done = null;
  hooks.handle = async (cmd, a, c, r, ctx) => {
    calls.push(cmd);
    if (/^plan retro /.test(cmd)) { done = add('retro-game-platform', 'planned', { request: cmd.slice(11) }); if (ctx && ctx.origin) ctx.origin.tasks.push(done.id); }
  };
  route = { intent: 'work', project: 'retro', request: 'shorten the highlight export', corrects_previous: false };
  await say('shorten the highlight export');
  assert.ok(done, 'the first message planned on retro');
  done.status = 'done'; done.finished = new Date().toISOString(); // approved and built before the owner noticed
  route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
  await say('no, I meant Crease');
  const r = replies.join('\n');
  assert.strictEqual(done.status, 'done', 'finished work is left alone');
  assert.ok(r.includes(`${done.id} (retro) already finished, so I left it alone.`), r);
  assert.doesNotMatch(r, /discard/i);
  assert.doesNotMatch(r, /Dropped/);
  assert.match(calls[calls.length - 1], /^plan crease shorten the highlight export/, 'the Crease plan is still made');
});

test('correcting a project while its approved build waits in the queue prevents that build from starting', async () => {
  const { channel, replies, say, add } = setup();
  const plans = [];
  const planOnly = async (cmd, author, cfg, reply, ctx) => {
    const repo = cmd.startsWith('plan retro ') ? 'retro-game-platform' : 'the-crease';
    assert.match(cmd, /^plan (retro|crease) /);
    const task = add(repo, 'planned');
    ctx.origin.tasks.push(task.id);
    plans.push(task);
  };
  hooks.handle = planOnly;
  route = { intent: 'work', project: 'retro', request: 'check the preview export' };
  await say('check the preview export using Codex');
  const original = plans[0];

  const gate = Promise.withResolvers();
  let unrelatedFinished = false;
  const unrelated = tasks._test.exclusive('another job', assert.fail, async () => {
    await gate.promise;
    unrelatedFinished = true;
  });
  // Exercise the real approve command and queue. Stop at the build announcement if
  // the old bug returns, before the test could start any Git or agent process.
  const approvalReplies = [];
  const onApprovalReply = async msg => {
    approvalReplies.push(msg);
    if (msg.includes('approved. Working')) throw new Error('unexpected build start');
  };
  try {
    hooks.handle = null;
    await tasks.handle(`approve ${original.id}`, 'owner', {}, onApprovalReply, { channel });
    assert.equal(original.queued, true);
    hooks.handle = planOnly;
    route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
    await say('no, I meant Crease');
    assert.ok(replies.some(msg => msg.includes(`Dropped ${original.id}`)));
    assert.equal(unrelatedFinished, false);
  } finally {
    const idle = new Promise(resolve => tasks.whenIdle(resolve));
    gate.resolve();
    await unrelated;
    await idle;
  }
  assert.equal(original.status, 'superseded');
  assert.equal(original.queued, false);
  assert.doesNotMatch(approvalReplies.join('\n'), /approved\. Working|unexpected build start/i);
  assert.equal(unrelatedFinished, true);
  assert.equal(plans.length, 2);
  assert.equal(plans[1].repo, 'the-crease');
  assert.equal(plans[1].status, 'planned');
  assert.ok(!plans[1].approved);
});

test('clear case: a new request after an earlier one plans its own request', async () => {
  const { calls, say } = setup();
  route = { intent: 'work', project: 'retro', request: 'add a pause menu' };
  await say('add a pause menu to retro');
  route = { intent: 'work', project: 'crease', request: 'speed up the highlight export', corrects_previous: false };
  await say('speed up the crease highlight export with medium effort');
  const last = calls[calls.length - 1];
  assert.match(last, /^plan crease speed up the highlight export/);
  assert.match(last, /medium effort/);
});


test('live routing honors the fast role and preserves legacy fallback', async () => {
  const {channel} = setup();
  route = {intent:'chat'};
  for (const [cfg, expected] of [
    [{OLLAMA_FAST_MODEL:'small:4b', OLLAMA_MODEL:'legacy:30b'}, 'small:4b'],
    [{OLLAMA_MODEL:'legacy:30b'}, 'legacy:30b'],
    [{}, 'qwen3:30b'],
  ]) {
    requests = [];
    await tasks.converse('hello there', 'owner', cfg, async()=>{}, {channel,history:[]});
    assert.equal(requests.length,1);
    assert.equal(requests[0].model,expected);
    assert.ok(requests[0].format.properties.intent.enum.includes('action'));
    assert.ok(!requests[0].format.properties.intent.enum.includes('daily_summary'));
    assert.deepEqual(requests[0].format.properties.action.enum,['none',null]);
  }
});

test('correction is attributed to the same owner and cannot teach from another speaker',async()=>{
  const {channel,replies}=setup();
  const say=(text,userId)=>tasks.converse(text,'owner',{},async m=>replies.push(m),{channel,userId,ownerProfile:true,history:[]});
  route={intent:'chat'};
  await say('check overtime rules','a');
  route={intent:'look',project:'sixes',request:'check overtime rules',corrects_previous:true};
  await say('no use sixes','b');
  assert.ok(!tasks.loadPhrases().some(p=>p.text==='check overtime rules'));
  route={intent:'chat'};
  await say('check sudden death rules','a');
  route={intent:'look',project:'sixes',request:'check sudden death rules',corrects_previous:true};
  await say('no check sixes','a');
  const corrected=tasks.loadPhrases().find(p=>p.text==='check sudden death rules' && p.source==='correction');
  assert.ok(corrected);
  assert.ok(replies.some(m=>m.includes('verify phrase '+tasks.phraseId(corrected))));
});

test('teaching rejects contextual aliases and respects both sides of a correction',async()=>{
  const {channel,replies}=setup();
  const say=(text,extra={})=>tasks.converse(text,'owner',{},async m=>replies.push(m),
    {channel,userId:'a',ownerProfile:true,history:[],...extra});
  const before=tasks.loadPhrases();
  const look={intent:'look',project:'retro'};
  for(const patch of [{then:[{intent:'chat'}]},{then:[look]},{task:'T99999'},{same_as:'T99999'},
    {clarify:'which?'},{revise:true},{project:null},{intent:'merge'}]){
    route={...look,...patch};
    await say('when I say arcade stats, I mean examine the scores');
    assert.match(replies.at(-1),/not saved/);
  }
  route=look;
  for(const extra of [{ownerProfile:false},{training:'never'},{training:false},{training:'off'}])
    await say('when I say arcade stats, I mean examine the scores',extra);
  for(const [i,first,second] of [[1,'off','on'],[2,'on','off'],[3,'never','on'],[4,'on',false]]){
    route={intent:'chat'};
    await say('arcade totals '+i,{training:first});
    route={...look,corrects_previous:true};
    await say('no use retro',{training:second});
  }
  assert.deepEqual(tasks.loadPhrases(),before);
});

test('explicit aliases outrank inferred corrections and stale actions go back to the router',async()=>{
  const {channel,calls}=setup();
  let runs=0;
  const actions={usage:{label:'usage',run:async()=>{runs++;}}};
  const say=(text,available=actions)=>tasks.converse(text,'owner',{},async()=>{},
    {channel,userId:'a',ownerProfile:true,history:[],actions:available});
  route={intent:'action',action:'usage'};
  await say('when I say meter reading, I mean show usage');
  route={intent:'chat'};
  await say('meter reading');
  assert.equal(runs,1);
  route={intent:'look',project:'hub',corrects_previous:true};
  await say('no check hub');
  assert.ok(calls.length);
  assert.equal(tasks.loadPhrases().find(p=>p.text==='meter reading').route.action,'usage');
  route={intent:'chat'};
  const count=requests.length;
  await say('meter reading',{});
  assert.equal(requests.length,count+1);
  assert.doesNotMatch(requests.at(-1).messages[1].content,/meter reading" ->/);
  assert.equal(runs,1);
});

// Dec 15 (owner): Qwen 4 pads the router's next steps. A padded single request plans once; a full list keeps its order.
test('padded router steps run once, and a listed sequence follows the owner\'s order',async()=>{
  const {say,calls,replies}=setup();
  route={intent:'work',project:'x3',action:'none',request:'Add a regression test to x3 for an empty name.',
    then:[{intent:'work',project:'x3',action:'none',request:'Write the test'},{intent:'work',project:'x3',action:'none',request:'Run the tests'},
      {intent:'work',project:'x3',action:'none',request:'Commit'},{intent:'work',project:'x3',action:'none',request:'Open a PR'}]};
  await say('Add a regression test to x3 for an empty name.');
  assert.equal(calls.length,1);
  assert.match(calls[0],/^plan x3 /i);
  assert.ok(!replies.some(r=>/^Got \d+ things/.test(r)),replies.join('\n'));
  calls.length=0;replies.length=0;
  route={intent:'work',project:'sixes',action:'none',request:'Add a smoke test to sixes.',order_matters:false,
    then:[{intent:'look',project:'x3',action:'none',request:'Explain the file layout of x3'},{intent:'work',project:'sixes',action:'none',request:'Add a smoke test to sixes.'}]};
  await say('Explain the file layout of x3, then add a smoke test to sixes.');
  assert.match(replies.find(r=>/^Got 2 things/.test(r)),/in the order you gave:\n1\. look into x3[^\n]*\n2\. plan sixes/i);
  assert.deepEqual(calls.map(c=>c.split(' ').slice(0,2).join(' ').toLowerCase()),['look x3','plan sixes']);
  route=null;
});
