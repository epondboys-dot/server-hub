'use strict';
require('./isolate-home');
// Owner, Dec 2: answering a waiting plan's questions ("T49: yes. Use the policy... then I approve T49") revises that
// plan instead of being refused as a buried command. The revised plan still needs its own go.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('answers to a waiting plan revise that plan; plain commands are left alone', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-revise-'));
  process.env.HOME = home;
  try {
    delete require.cache[require.resolve('../tasks')];
    const tasks = require('../tasks');
    const st = tasks._test.state();
    st.tasks.T49 = { id: 'T49', n: 49, repo: 'retro-game-platform', status: 'planned', request: 'what is next', plan: 'In short: x', created: new Date().toISOString() };
    st.tasks.T50 = { id: 'T50', n: 50, repo: 'retro-game-platform', status: 'done', request: 'y', plan: 'z', created: new Date().toISOString() };
    const rv = tasks.revisionFor('T49 : Answering some of those questions : yes. Use the policy. Yes. One backlog item forward sounds like the middle ground. Make those changes then I approve T49');
    assert.equal(rv.task.id, 'T49');
    assert.equal(rv.approveAfter, true);
    assert.match(rv.changes, /Use the policy\. Yes\. One backlog item forward/);
    assert.doesNotMatch(rv.changes, /approve T49/i);
    assert.ok(tasks.revisionFor('T49 - skip the browser suite, run the rest'));
    for (const m of ['approve T49', 'T49: go', 'T49: yes', 'discard T49', 'T50: change step 2 please', 'T99: change step 2 please'])
      assert.equal(tasks.revisionFor(m), null, m);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
