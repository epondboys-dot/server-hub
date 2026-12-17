'use strict';
require('./isolate-home');
// Owner, Dec 9: "pull pr 68" should SHOW the PR (read-only), and `clear tasks` empties the tasks list without deleting.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-showpr-'));
process.env.HOME = process.env.USERPROFILE = home;
const tasks = require('../tasks');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

function github(t) {
  const calls = [];
  const response = (status, data) => ({ ok: status < 300, status, json: async () => data });
  t.mock.method(global, 'fetch', async (url, { method }) => {
    calls.push({ url, method: method || 'GET' });
    if(url.includes('/check-runs?'))return response(200,{total_count:1,check_runs:[{name:'Hub checks',app:{slug:'github-actions'},head_sha:'c'.repeat(40),status:'completed',conclusion:'success'}]});
    if (url.includes('/pulls?state=open')) return response(200, [{ number: 68, title: 'Show the first Sixes compiler errors', user: { login: 'epondboys-dot' } }, { number: 67, title: 'docs: model plan', user: { login: 'epondboys-dot' }, draft: true }]);
    if (url.endsWith('/pulls/68')) return response(200, { number: 68, state: 'open', merged: false, title: 'Show the first Sixes compiler errors and PA log path in Discord',
      user: { login: 'epondboys-dot' }, mergeable: true, additions: 27, deletions: 2, changed_files: 3, body: 'Preserve worker diagnostics across SSH and Discord truncation.\n\n🤖 Generated with [Claude Code](x)',
      mergeable_state:'clean',base: { ref: 'main' }, head: { repo:{full_name:'org/server-hub'},ref: 'codex/sixes-build-errors', sha: 'c'.repeat(40) } });
    if (url.includes('/pulls/68/files')) return response(200, [{ filename: 'jarvis-bot/build-failure.js', additions: 12, deletions: 0 }]);
    throw Error('Unexpected call: ' + url);
  });
  return calls;
}
const send = async c => { const out = []; await tasks.handle(c, 'owner', { GITHUB_OWNER: 'org', JARVIS_PUSH_TOKEN: 'test-only' }, async m => out.push(m)); return out.join('\n'); };

test('pr / pull pr / show pr show a pull request read-only; prs lists open ones', async t => {
  const calls = github(t);
  for (const c of ['pull pr 68', 'pull pr68', 'pr 68', 'show pr #68', 'view pr 68']) {
    assert.ok(tasks.isTaskCommand(c), c + ' is a command, not a project plan');
    const r = await send(c);
    assert.match(r, /\*\*PR #68\*\*: Show the first Sixes compiler errors/);
    assert.match(r, /Preserve worker diagnostics/);
    assert.match(r,/GitHub Actions .*1 passed/);
    assert.doesNotMatch(r, /Generated with/);
    assert.match(r, /build-failure\.js \(\+12\/-0\)/);
    assert.match(r, /Merges cleanly\. To merge: `merge pr 68`/);
  }
  assert.ok(calls.every(c => c.method === 'GET'), 'never writes to GitHub');
  const list = await send('prs');
  assert.match(list, /#68.*Show the first Sixes/); assert.match(list, /#67.*draft/);
});

test('clear tasks hides finished tasks from the list only; tasks all brings them back', async () => {
  const st = tasks._test.state();
  st.tasks.T1 = { id: 'T1', n: 1, repo: 'lax-sixes', status: 'done', agent: 'codex', request: 'fix score', doneBy: 'codex' };
  st.tasks.T2 = { id: 'T2', n: 2, repo: 'server-hub', status: 'discarded', agent: 'claude', request: 'do not restart pc' };
  st.tasks.T3 = { id: 'T3', n: 3, repo: 'lax-sixes', status: 'working', agent: 'codex', request: 'still running' };
  assert.ok(tasks.isTaskCommand('clear tasks'));
  assert.match(await send('clear tasks'), /Cleared 2 task\(s\) from the list \(T1, T2\).*1 still running/s);
  const list = await send('tasks');
  assert.match(list, /T3/); assert.doesNotMatch(list, /\*\*T1\*\*|\*\*T2\*\*/);
  assert.equal(st.tasks.T1.dismissed, undefined, 'not dismissed: commit and what-needs-me unaffected');
  assert.match(await send('tasks all'), /\*\*T1\*\* \[done, cleared\]/);
  assert.match(await send('tasks clear'), /Cleared 0|already clear/);
});
