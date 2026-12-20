'use strict';
require('./isolate-home');
// Owner, Dec 2: step 1 toward a local model as capable as the paid agents: save what they do, with the owner's verdict.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('training examples record agent work with the owner verdict, mask secrets and survive task removal', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-training-'));
  process.env.HOME = process.env.USERPROFILE = home; process.env.TRAINING_DIR = path.join(home, 'hub', 'training');
  try {
    delete require.cache[require.resolve('../training')];
    const tr = require('../training');
    fs.mkdirSync(path.join(home, 'hub', 'tasks'), { recursive: true });
    const put = tasks => fs.writeFileSync(path.join(home, 'hub', 'tasks', 'tasks.json'), JSON.stringify({ tasks }));
    const local={id:'T95',repo:'server-hub',profile:'owner',kind:'look',status:'answered',agent:'local',request:'Where?',plan:'Local response'};
    put({T95:local});tr.collect();
    const exported=()=>fs.readFileSync(path.join(tr.DIR,'examples.jsonl'),'utf8');
    assert.match(exported(),/Local response/);
    put({T95:{...local,dismissed:true}});tr.collect();
    assert.doesNotMatch(exported(),/Local response/);
    tr.savePrompt('T60', 'plan', 'Plan the goalie fix. token=abcdefghijklmnop1234');
    tr.savePrompt('T60', 'do', 'Carry out the plan.');
    tr.saveDiff('T60', 'diff --git a/Goalie.cpp b/Goalie.cpp\n+clear();');
    put({
      T60: { id: 'T60', repo: 'lax-sixes', status: 'done', agent: 'codex', doneBy: 'codex', approved: 'x', plan: 'In short: tune the clear', summary: 'Changed: clear timing', files: ['Goalie.cpp'], merged: true },
      T61: { id: 'T61', repo: 'retro-game-platform', status: 'discarded', agent: 'claude', plan: 'In short: a bad plan' },
      T62: { id: 'T62', repo: 'server-hub', kind: 'look', status: 'answered', agent: 'claude', localTried: true, plan: 'The queue works like this' },
    });
    fs.writeFileSync(path.join(home, 'hub', 'phrases.json'), JSON.stringify([{ text: 'whats up with sixes', route: { intent: 'look', project: 'lax-sixes' } }]));
    const taskPath=path.join(home,'hub/tasks/tasks.json');
    const scoped=JSON.parse(fs.readFileSync(taskPath));
    scoped.tasks.T99={id:'T99',profile:'bridges-founders',training:'off',plan:'restricted plan',status:'done'};
    fs.writeFileSync(taskPath,JSON.stringify(scoped));
    const phraseFile=path.join(home,'hub/phrases.json');
    const list=JSON.parse(fs.readFileSync(phraseFile));
    list.push({profile:'x3-owner',training:'off',text:'restricted phrase',route:{intent:'look'}});
    fs.writeFileSync(phraseFile,JSON.stringify(list));
    let s = tr.collect();
    assert.doesNotMatch(fs.readFileSync(path.join(tr.DIR,'examples.jsonl'),'utf8'),/restricted/);
    assert.equal(s.total, 5);
    assert.deepEqual(s.byVerdict, { approved: 1, merged: 1, rejected: 1, answered: 1, 'owner taught': 1 });
    assert.equal(s.withDiff, 1);
    assert.equal(s.good, 3); // an answered question still needs owner acceptance
    const file = path.join(home, 'hub', 'training', 'examples.jsonl');
    const raw = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(raw, /abcdefghijklmnop1234/);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const ex = raw.trim().split('\n').map(l => JSON.parse(l));
    const build = ex.find(e => e.meta.key === 'T60:do');
    assert.match(build.messages[2].content, /Changed: clear timing[\s\S]*```diff[\s\S]*\+clear\(\);/);
    assert.equal(ex.find(e => e.meta.key === 'T62:look').meta.localTried, true);
    // The task list loses T61; its example stays. T60's verdict can still change.
    put({ T60: { id: 'T60', repo: 'lax-sixes', status: 'done', doneBy: 'codex', approved: 'x', plan: 'In short: tune the clear', summary: 'Changed: clear timing', dismissed: true } });
    s = tr.collect();
    assert.equal(s.total, 5);
    fs.writeFileSync(phraseFile, JSON.stringify(['token=abcdefghijklmnop1234','[masked]','x3 schedule','Bridges'].map(text=>({text,route:{intent:'look'}}))));
    assert.equal(tr.collect().byKind.route, undefined);
    assert.doesNotMatch(fs.readFileSync(file,'utf8'), /whats up with sixes|abcdefghijklmnop1234/);
    assert.equal(tr.mayLearn({repo:'x3-discord-admin-ai'}),false);
    assert.equal(tr.mayLearn({route:{action:'bridges_status'}}),false);
    assert.equal(s.byVerdict.rejected, 2); // T61 kept, T60's build now dismissed
    tr.savePrompt('T70','plan','If what the owner asks for clearly lives in a different project than this one (hub, bridges, x3), reply with only one line: "WRONG PROJECT: <name> - <why, in a few words>" and nothing else.\nReview the queue.');
    tr.savePrompt('T71','plan','BTB project data');
    fs.appendFileSync(file,JSON.stringify({meta:{key:'T900:look',kind:'look'},messages:[{content:'BTB project data'}]})+'\n');
    const hub={repo:'server-hub',status:'done',agent:'claude',plan:'Queue checks'};
    put({T70:{...hub,id:'T70'},T71:{...hub,id:'T71'},T72:{...hub,id:'T72',plan:'Ex three schedule'},
      T73:{...hub,id:'T73',originalMessage:'Gym schedule'}});
    tr.collect();
    const filtered=fs.readFileSync(file,'utf8');
    assert.match(filtered,/Review the queue/);
    assert.doesNotMatch(filtered,/T7[123]|T900|WRONG PROJECT|BTB project data|Ex three schedule/);
    put({T70:{...hub,id:'T70',plan:'BTB project data'}});
    tr.collect();
    assert.doesNotMatch(fs.readFileSync(file,'utf8'),/T70/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); delete process.env.TRAINING_DIR; }
});
