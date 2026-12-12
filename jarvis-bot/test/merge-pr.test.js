'use strict';
// Owner, Dec 3: merge someone else's pull request (Codex's) from Discord, with a preview and a pinned confirm.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-mergepr-'));
process.env.HOME = process.env.USERPROFILE = home;
const tasks = require('../tasks');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const A = 'a'.repeat(40), B = 'b'.repeat(40);

function scenario(t, { draft = false, fork = false } = {}) {
  const calls = [], replies = [];
  let sha = A;
  const response = (status, data) => ({ ok: status < 300, status, json: async () => data });
  t.mock.method(global, 'fetch', async (url, { method, body }) => {
    calls.push({ url, method, payload: body && JSON.parse(body) });
    if (url.endsWith('/pulls/19')) return response(200, { number: 19, state: 'open', merged: false, draft, title: 'Voice notes', commits: 2,
      user: { login: 'codex' }, mergeable: true, base: { ref: 'main' }, head: { ref: 'codex/voice', sha, repo: { full_name: fork ? 'someone/server-hub' : 'org/server-hub' } } });
    if (url.includes('/pulls/19/files')) return response(200, [{ filename: 'jarvis-bot/voice-notes.js' }]);
    if (url.endsWith('/pulls/19/merge')) return response(200, { merged: true, sha: B });
    if (url.endsWith('/merges')) return response(201, { sha: B });
    throw Error('Unexpected call: ' + url);
  });
  const send = async c => { await tasks.handle(c, 'owner', { GITHUB_OWNER: 'org', JARVIS_PUSH_TOKEN: 'test-only' }, async m => replies.push(m)); return replies.at(-1); };
  return { calls, send, move: () => { sha = B; } };
}

test('merge pr previews, then merges exactly the previewed commit', async t => {
  const { calls, send } = scenario(t);
  assert.match(await send('confirm merge pr 19'), /first so you can see/);
  const preview = await send('merge pr 19');
  assert.match(preview, /PR #19.*Voice notes/s); assert.match(preview, /voice-notes\.js/); assert.match(preview, /merges cleanly/);
  assert.match(await send('confirm merge pr19'), /Merged PR #19 into main of org\/server-hub.*update/s); // no space works too
  assert.equal(calls.at(-1).payload.sha, A);
});

test('single PR confirmations belong to the owner and channel that saw the preview',async t=>{
  const {calls}=scenario(t);
  const run=(text,userId,channel)=>tasks.handle(text,'owner',{GITHUB_OWNER:'org',JARVIS_PUSH_TOKEN:'test-only'},async()=>{},{userId,channel});
  await run('merge pr 19','1','hq');
  await run('confirm merge pr19','2','hq');
  await run('confirm merge pr19','1','dm');
  assert.equal(calls.filter(c=>c.method==='PUT').length,0);
  await run('confirm merge pr19','1','hq');
  assert.equal(calls.filter(c=>c.method==='PUT').length,1);
});

test('a draft merges through the commit, not the PR endpoint', async t => {
  const { calls, send } = scenario(t, { draft: true });
  assert.match(await send('merge pr 19'), /draft/);
  assert.match(await send('confirm merge pr 19'), /it was a draft/);
  assert.ok(calls.at(-1).url.endsWith('/merges')); assert.equal(calls.at(-1).payload.head, A);
});

test('a PR that moved after the preview is not merged', async t => {
  const { calls, send, move } = scenario(t);
  await send('merge pr 19'); move();
  assert.match(await send('confirm merge pr 19'), /changed since your preview/);
  assert.ok(!calls.some(c => c.method === 'PUT' || c.url.endsWith('/merges')));
});

test('forks and Bridges are refused', async t => {
  const { send } = scenario(t, { fork: true });
  assert.match(await send('merge pr 19'), /another repository/);
  assert.match(await send('merge pr 19 bridges'), /founder/);
});
