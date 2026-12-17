'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('failed refresh keeps the published index and releases the cross-process learner lock', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-snapshot-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_DIR = path.join(home, 'index');
  process.env.KB_PROJECTS = path.join(home, 'repos');
  process.env.OLLAMA_URL = 'http://localhost:11434';
  const kb = require('../knowledge');
  assert.match(kb.learnStatus(), /No learning run/);
  const dir = path.join(home, 'hub/tasks');
  fs.mkdirSync(dir, { recursive: true });
  const put = tasks => fs.writeFileSync(path.join(dir, 'tasks.json'), JSON.stringify({ tasks }));
  const learn = () => kb.learn({ cards: false, log() {} });
  const task = n => ({ id: 'T' + n, repo: 'server-hub', status: 'done', summary: 'Fixture passage ' + n });
  put([task(0)]);
  const lateBatch = Promise.withResolvers(), resume = Promise.withResolvers();
  let batches = 0, interrupt = false;
  t.mock.method(global, 'fetch', async (url, opts) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    if (url.endsWith('/api/chat')) return { ok: true, json: async () => ({ message: { content: 'newly generated skill card marker' } }) };
    const { input } = JSON.parse(opts.body);
    if (interrupt && ++batches === 5) {
      lateBatch.resolve();
      await resume.promise;
      return { ok: true, json: async () => ({ embeddings: [] }) };
    }
    return { ok: true, json: async () => ({ embeddings: input.map(() => [0, 1]) }) };
  });
  await learn();
  kb.configure({OLLAMA_AGENT_MODEL:'test-agent:1',OLLAMA_MODEL:'old:1'});
  t.mock.method(global,'fetch',async (url,opts)=>{
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const body=JSON.parse(opts.body);
    if (url.endsWith('/api/embed')) return {ok:true,json:async()=>({embeddings:body.input.map(text=>text==='irrelevant' ? [1,0] : [0,1])})};
    assert.equal(body.model,'test-agent:1');
    return {ok:true,json:async()=>({model:'observed-agent:1',message:{content:'fixture answer [1]'}})};
  });
  assert.match(await kb.answer('irrelevant'),/could not find a relevant passage/);
  assert.match(kb.modelStatus(),/unobserved/);
  const chunks=['one','two','three'].map(source=>({source,project:'fixture'}));
  assert.match(kb.citedAnswer('Answer [3].',chunks),/\[3\] fixture .* three/);
  assert.doesNotMatch(kb.citedAnswer('Answer [3].',chunks),/one|two/);
  for (const text of ['Unknown','Guess [4].','Guess [1] [0].','INSUFFICIENT_EVIDENCE [2]']) {
    assert.match(kb.citedAnswer(text,chunks),/could not verify/);
  }
  assert.match(await kb.answer('fixture'),/fixture answer \[1\]/);
  assert.match(kb.modelStatus(),/last ask reply this session: observed-agent:1/);
  global.fetch.mock.restore();
  const previous = kb.stats();
  put(Array.from({ length: 70 }, (_, i) => task(i + 1))); // 70 task passages; learning also adds the "Local models in use now" passage (71)
  interrupt = true;
  const refresh = learn();
  await lateBatch.promise;
  try {
    assert.deepEqual(kb.stats(), previous);
    const progress = kb.learnStatus();
    assert.match(progress, /Last reported step.*64 of 71 staged/);
    assert.ok(progress.includes(previous.learnedAt));
    // The scheduled learner is a separate Node process. It should return immediately.
    const result = execFileSync(process.execPath, ['-e',
      'require(process.argv[1]).learn({cards:false}).then(r=>process.stdout.write(JSON.stringify(r)))',
      require.resolve('../knowledge')], { encoding: 'utf8', timeout: 5000 });
    assert.deepEqual(JSON.parse(result), { busy: true });
    const fromAnotherProcess = execFileSync(process.execPath, [require.resolve('../knowledge'), 'status'], { encoding: 'utf8', timeout: 5000 });
    assert.equal(fromAnotherProcess.trim(), progress);
  } finally { resume.resolve(); }
  await assert.rejects(refresh, /incomplete search vectors/);
  assert.match(kb.learnStatus(), /Learning stopped during this step.*64 of 71 staged/);
  assert.deepEqual(kb.stats(), previous);
  interrupt = false;
  const retried = await learn();
  assert.equal(retried.embedded, 71);
  assert.match(kb.learnStatus(), /Learning completed.*71 newly indexed/);
  assert.deepEqual(kb.stats().passages.map(r => r.n), [71]);
  const repo = path.join(process.env.KB_PROJECTS, 'server-hub');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'README.md'), 'A fixture project for testing knowledge cards.');
  await kb.learn({ cards: true, log() {} });
  const hits = await kb.search('what did Jarvis learn?', 100, 'server-hub');
  assert.ok(hits.some(hit => hit.source === 'skill card server-hub.md' && hit.text.includes('newly generated skill card marker')));
});
