require('./isolate-home');
// Dec 16 (owner): the brain shows every agent with its home and health, and each project's artifacts by kind.
// Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { roster, judge } = require('../brain-agents');
const lib = require('../brain-library');
const outbox = require('../outbox');

const now = Date.parse('2026-12-16T16:00:00Z'), h = 3600000, iso = t => new Date(t).toISOString();
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-organized-'));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('health comes only from recorded outcomes', () => {
  assert.equal(judge({ runs: 0 }), 'idle');
  assert.equal(judge({ runs: 4 }), 'unproven');
  assert.equal(judge({ runs: 1, good: 1 }), 'unproven', 'one success is not yet a pattern');
  assert.equal(judge({ runs: 5, good: 5 }), 'healthy');
  assert.equal(judge({ runs: 5, good: 3, bad: 2 }), 'watch');
  assert.equal(judge({ runs: 5, good: 4, bad: 1, lastTwoBad: true }), 'watch');
  assert.equal(judge({ runs: 5, good: 1, bad: 4 }), 'failing');
});

test('the roster lists builders, local AI, helpers, roles and services with home and evidence', () => {
  const pass = key => ({ key, status: 'passed' });
  const T = (id, repo, extra) => ({ id, n: +id.slice(1), repo, channel: 'c', profile: 'owner', kind: 'plan', finished: iso(now - 20 * h), ...extra });
  const tasks = [
    T('T81', 'retro-game-platform', { status: 'done', doneBy: 'claude', workflow: { checks: ['unit'] }, checkResults: [pass('unit')] }),
    T('T82', 'server-hub', { status: 'done', doneBy: 'claude', workflow: { checks: ['hub'] }, checkResults: [pass('hub')], repair: { finished: true } }),
    T('T76', 'retro-game-platform', { status: 'failed', doneBy: 'codex', workflow: { checks: ['layout'] }, checkResults: [{ key: 'layout', status: 'failed' }] }),
    T('T70', 'lax-sixes', { status: 'done', doneBy: 'codex', workflow: { checks: ['x'] }, checkResults: [{ key: 'x', status: 'failed' }] }),
    T('T60', 'server-hub', { status: 'done', doneBy: 'claude', finished: iso(now - 20 * 24 * h), workflow: { checks: ['hub'] }, checkResults: [pass('hub')] }),
    T('T77', 'x3-discord-admin-ai', { status: 'done', doneBy: 'codex', review: { result: 'clear', at: iso(now - 2 * h) } }),
    T('T99', 'server-hub', { status: 'done', doneBy: 'claude', profile: 'founders', workflow: { checks: ['hub'] }, checkResults: [pass('hub')] }),
  ];
  const usage = [
    { at: iso(now - h), agent: 'claude', kind: 'do', ms: 600000, machine: 'jarvis' },
    { at: iso(now - 2 * h), agent: 'codex', kind: 'do', ms: 300000, machine: 'pa-pc' },
    { at: iso(now - h), agent: 'local', kind: 'look', outcome: 'answered', repo: 'retro-game-platform', specialist: 'auto-layout' },
    { at: iso(now - h), agent: 'local', kind: 'look', outcome: 'error' },
    { at: iso(now - h), agent: 'local', kind: 'prep', outcome: 'used' },
  ];
  const profiles = [{ repo: 'retro-game-platform', name: 'auto-layout', job: 'Investigate layout defects.', generated: true },
    { repo: 'server-hub', name: 'queue', job: 'Explain approvals.' }, { repo: 'nowhere', name: 'stray' }, { repo: 'server-hub', name: 'Bad Name' }];
  const ratings = { a: { repo: 'retro-game-platform', specialist: 'auto-layout', rating: 'wrong', ratedAt: iso(now - h) },
    b: { repo: 'retro-game-platform', specialist: 'auto-layout', rating: 'wrong', ratedAt: iso(now - h) } };
  const analysis = [{ key: 'hub', current: {}, previous: {}, roles: [{ name: 'Updater specialist', success: 3, uses: 3, hits: 2, reason: 'stay-up', guide: 'Keep it up.' }] }];
  const r = roster({ tasks, usage, profiles, ratings, analysis, now, voice: { status: 'broken', speaking: { ok: false, ms: 900 }, hearing: { ok: true, ms: 1200 }, workers: 'off' },
    autopilot: 'Retro · running · 1/3\n3/12 paid attempts today', screen: { name: 'qwen4', passed: 90, total: 96, cases: 96 }, cfg: { OLLAMA_MODEL: 'qwen4' } });
  const by = id => r.agents.find(a => a.id === id);

  const claude = by('builder-claude');
  assert.equal(claude.health, 'healthy');
  assert.equal(claude.line, '2 builds · 2 verified · 1 first try', 'old and founder tasks are left out; a repaired build is not first try');
  assert.equal(claude.home, 'Jarvis (Mac mini)');
  assert.match(claude.detail.join(' '), /thinks in Anthropic's cloud/);
  const codex = by('builder-codex');
  assert.equal(codex.health, 'watch', 'two failed builds in a row');
  assert.match(codex.home, /PA PC/);
  assert.equal(by('local-router').health, 'healthy');
  assert.equal(by('local-router').line, '90/96 routing tests');
  assert.match(by('local-researcher').detail.join(' '), /1 answered locally, 0 handed off, 1 errors/);
  assert.equal(by('local-planner').line, '1 plan prepared');
  const helper = by('helper-retro-auto-layout');
  assert.equal(helper.health, 'failing', 'two wrong ratings');
  assert.equal(helper.project, 'retro');
  assert.match(helper.line, /made automatically · 1 use/);
  assert.equal(by('helper-hub-queue').health, 'idle');
  assert.equal(r.agents.filter(a => a.group === 'Research helpers').length, 2, 'unknown projects and bad names are skipped');
  assert.equal(by('role-hub-Updater specialist').line, 'hub · 3/3 verified after assignment');
  assert.equal(by('service-voice').health, 'failing');
  assert.match(by('service-voice').detail.join(' '), /Speaking: not working · 0\.9 s/);
  assert.equal(by('service-autopilot').line, '1 goal running');
  assert.equal(by('service-reviewer').line, '1 review · 1 clear');
  assert.ok(r.agents.every(a => r.groups.includes(a.group) && a.home && a.line && Array.isArray(a.detail)));
  assert.deepEqual(r.summary, { total: r.agents.length, healthy: r.agents.filter(a => a.health === 'healthy').length,
    watch: 1, failing: 3, unproven: r.agents.filter(a => a.health === 'unproven').length, idle: r.agents.filter(a => a.health === 'idle').length, remote: true });
});

test('a project lists artifacts by kind, recent build outputs and merged pull requests', () => {
  const dir = path.join(home, 'hub', 'brain-library', 'retro');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'Arcade pitch deck.pptx'), 'PK fake');
  fs.writeFileSync(path.join(dir, 'Launch slides.pdf'), '%PDF fake');
  fs.writeFileSync(path.join(dir, 'Rules.pdf'), '%PDF fake');
  fs.writeFileSync(path.join(dir, 'scores.csv'), 'a,b\n1,2\n');
  fs.writeFileSync(path.join(dir, 'page.html'), '<script>alert(1)</script>');
  fs.writeFileSync(path.join(dir, 'private notes.md'), 'x');
  for (const [id, files] of [['T81', { 'summary.md': '# Done\n', 'shot.png': Buffer.from('89504e470d0a1a0a00', 'hex'), 'api token.txt': 'x', 'run.exe': 'x' }],
    ['T50', { 'old.md': 'old' }], ['T76', { 'fail.md': 'x' }]]) {
    fs.mkdirSync(path.join(home, 'hub', 'outbox', id), { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(home, 'hub', 'outbox', id, name), body);
  }
  const rows = [
    { id: 'T81', n: 81, repo: 'retro-game-platform', channel: 'c', profile: 'owner', kind: 'plan', status: 'done', finished: iso(Date.now() - h), pr: 153, merged: iso(Date.now() - h), request: 'Fix the lobby overflow' },
    { id: 'T50', n: 50, repo: 'retro-game-platform', channel: 'c', profile: 'owner', kind: 'plan', status: 'done', finished: iso(Date.now() - 40 * 24 * h) },
    { id: 'T76', n: 76, repo: 'retro-game-platform', channel: 'c', profile: 'owner', kind: 'plan', status: 'failed', finished: iso(Date.now() - h) },
  ];
  const data = { projects: [{ key: 'all' }, { key: 'retro', checks: [] }] };
  lib.enrich(data, rows, 'c', [], null, null, home, null, repo => 'epondboys-dot/' + repo);
  const p = data.projects[1];
  assert.deepEqual(p.library.map(i => [i.name, i.group]), [['Arcade pitch deck.pptx', 'Presentations'], ['Launch slides.pdf', 'Presentations'],
    ['Rules.pdf', 'Documents'], ['scores.csv', 'Data']], 'HTML and private-looking files stay out');
  assert.deepEqual(p.outputs.map(o => [o.task, o.name, o.group]), [['T81', 'shot.png', 'Images'], ['T81', 'summary.md', 'Documents']],
    'only finished tasks from the last 30 days, safe names only');
  assert.deepEqual(p.links, [{ task: 'T81', label: 'PR #153 · Fix the lobby overflow', url: 'https://github.com/epondboys-dot/retro-game-platform/pull/153', at: Date.parse(rows[0].merged) }]);
  const summary = p.outputs.find(o => o.name === 'summary.md');
  assert.deepEqual(lib.output(data, 'retro', summary.id, home), { data: Buffer.from('# Done\n'), type: 'text/plain', name: 'summary.md' });
  assert.equal(lib.output(data, 'retro', 'f'.repeat(64), home), null);
  assert.equal(lib.output(data, 'hub', summary.id, home), null, 'only within its own project');
  fs.writeFileSync(path.join(home, 'hub', 'outbox', 'T81', 'summary.md'), 'token = abc123');
  assert.equal(lib.output(data, 'retro', summary.id, home), null, 'content is checked again when opened');
  assert.equal(outbox.read('T81', '../T50/old.md', home), null);
});

test('the brain server serves a build output as a download to an open session', async () => {
  const { start } = require('../local-console');
  const data = { now: Date.now(), projects: [{ key: 'all', view: ['', '', ''], events: [] },
    { key: 'retro', outputs: [{ id: 'a'.repeat(64), task: 'T81', name: 'shot.png', type: 'image/png', size: 9 }] }] };
  fs.writeFileSync(path.join(home, 'hub', 'outbox', 'T81', 'shot.png'), Buffer.from('89504e470d0a1a0a00', 'hex'));
  const service = await start({ home, read: async () => data, ttl: 60000 });
  try {
    const auth = { Authorization: 'Bearer ' + service.key };
    const r = await fetch(service.origin + '/outputs/retro/' + 'a'.repeat(64), { headers: auth });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal(r.headers.get('content-disposition'), 'attachment');
    assert.match(r.headers.get('content-security-policy'), /sandbox/);
    assert.equal((await r.arrayBuffer()).byteLength, 9);
    assert.equal((await fetch(service.origin + '/outputs/retro/' + 'b'.repeat(64), { headers: auth })).status, 404);
    assert.equal((await fetch(service.origin + '/outputs/retro/' + 'a'.repeat(64))).status, 401);
  } finally { service.close(); }
});

test('Drive files show per project from the Jarvis Brain folder, and Bridges only from its own folder', async () => {
  const drive = require('../brain-drive');
  const file = (id, name, mimeType, extra = {}) => ({ id, name, mimeType, modifiedTime: '2026-12-15T12:00:00Z', webViewLink: 'https://docs.google.com/x/' + id, ...extra });
  const calls = [];
  const fake = {
    personal: { findFolder: async name => { calls.push('find ' + name); return 'root1234567'; },
      list: async (id, opt = {}) => opt.folders ? [{ id: 'retroFolder1', name: 'Retro' }, { id: 'x3Folder123', name: 'x3' }, { id: 'brFolder1234', name: 'Bridges' }, { id:'brTest1234',name:'Bridges test' }, { id: 'misc0000001', name: 'Receipts' }]
        : id === 'retroFolder1' ? [file('d1', 'Arcade pitch deck', 'application/vnd.google-apps.presentation'), file('d2', 'Launch plan', 'application/vnd.google-apps.document'),
          file('d3', 'Scores', 'application/vnd.google-apps.spreadsheet'), file('d4', 'photo.zip', 'application/zip'), file('d5', 'Evil', 'application/vnd.google-apps.document', { webViewLink: 'https://evil.example/x' })]
        : id === 'x3Folder123' ? [file('d6', 'Combine slides.pdf', 'application/pdf')] : [file('d9', 'secret founders plan', 'application/vnd.google-apps.document')] },
    bridges: { list: async id => { calls.push('bridges ' + id); return [file('b1', 'Founders agenda', 'application/vnd.google-apps.document')]; } },
  };
  const d = drive.create({ connect: async account => fake[account], now: () => 1000 });
  await d.refresh({ BRIDGES_DRIVE_FOLDER_ID: 'bridgesFolder01' });
  assert.deepEqual(d.files('retro').map(f => [f.name, f.kind, f.group]), [['Arcade pitch deck', 'Google Slides', 'Presentations'],
    ['Launch plan', 'Google Doc', 'Documents'], ['Scores', 'Google Sheet', 'Data']], 'unknown kinds and non-Google links are left out');
  assert.deepEqual(d.files('x3').map(f => [f.name, f.group]), [['Combine slides.pdf', 'Presentations']]);
  assert.deepEqual(d.files('bridges').map(f => [f.name, f.account]), [['Founders agenda', 'bridges']], 'Bridges files never come from the personal Drive');
  assert.deepEqual(calls, ['find Jarvis Brain', 'bridges bridgesFolder01']);
  assert.deepEqual(d.files('bridges-test'),[]);
  assert.equal(d.status().count, 5);
  assert.equal(drive.projectFor('Lacrosse'), 'sixes');
  assert.equal(drive.projectFor('Receipts'), null);
  // The owner's actual folder names (Dec 16).
  assert.deepEqual(['Trading Robot', 'The crease ', 'Retro game platform ', 'Lacrosse SIXES game', 'X3', 'Hub', 'Bridges test', 'Retro and X3 notes'].map(drive.projectFor),
    ['trading', 'crease', 'retro', 'sixes', 'x3', 'hub', 'bridges-test', null]);
  const missing = drive.create({ connect: async () => ({ findFolder: async () => null, list: async () => [] }), now: () => 1 });
  await missing.refresh({});
  assert.equal(missing.status().folder, 'missing');
  const broken = drive.create({ connect: async () => { throw Error('Request failed'); }, now: () => 1 });
  await broken.refresh({ BRIDGES_DRIVE_FOLDER_ID: 'bridgesFolder01' });
  assert.match(broken.status().error, /personal Drive: Request failed; Bridges Drive: Request failed/);
});

test('the Bridges Drive connection refuses folders outside its own', async () => {
  const { verifiedDrive } = require('../google-drive');
  const request = async url => ({ ok: true, json: async () => url.includes('/about') ? { user: { emailAddress: 'b@x.com' } } : { files: [] } });
  const d = await verifiedDrive('token', 'b@x.com', request, 'bridgesFolder01');
  await assert.rejects(d.list('otherFolder99'), /Folder not allowed/);
  await assert.rejects(d.findFolder('Jarvis Brain'), /Not for this account/);
  assert.deepEqual(await d.list('bridgesFolder01'), []);
});

test('Supabase status says running or paused from the public health check and notices changes', async () => {
  const s = require('../supabase-status');
  let status = 540, t = 0;
  const seen = [];
  const st = s.create({ now: () => ++t, request: async (url, opt) => { seen.push([url, opt.headers.apikey]); return { ok: status === 200, status }; } });
  const cfg = { SUPABASE_RETRO_URL: 'https://acjlgevrmugmltbmnfdi.supabase.co', SUPABASE_RETRO_KEY: 'sb_publishable_x' };
  let [r] = await st.check(cfg);
  assert.equal(r.state, 'paused');
  assert.equal(r.changed, false);
  assert.deepEqual(seen[0], ['https://acjlgevrmugmltbmnfdi.supabase.co/auth/v1/health', 'sb_publishable_x']);
  assert.match(st.text([r]), /rewind-arcade\*\* \(retro\): paused\. Restore it in the dashboard: <https:\/\/supabase\.com\/dashboard\/project\/acjlgevrmugmltbmnfdi>/);
  status = 200;
  [r] = await st.check(cfg);
  assert.equal(r.state, 'running');
  assert.equal(r.changed, true);
  assert.equal(st.get('retro').state, 'running');
  assert.deepEqual(await st.check({ SUPABASE_RETRO_URL: 'https://evil.example.com', SUPABASE_RETRO_KEY: 'x' }), []);
  assert.match(st.text([]), /No Supabase projects are set up/);
});
