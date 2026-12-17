require('./isolate-home');
// Dec 16 (owner): the file sweep lists work files by project, repos with work not on GitHub, Claude artifacts and
// private-looking names. Nothing is copied. Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sweep = require('../sweep');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const line = o => JSON.stringify(o);
const file = (p, root, kind, size = 100, extra = {}) => ({ machine: 'fl-pc', root, path: p, name: p.split('\\').pop(), ext: p.split('.').pop(), kind, size, mtime: '2026-12-10T10:00:00Z', ...extra });

test('files are placed by project, private names are held back, noise and duplicates are noticed', () => {
  fs.writeFileSync(path.join(dir, 'fl-pc-files.ndjson'), '\uFEFF' + [
    file('E:\\lax-sixes\\Lax Video Game\\Recordings\\pad test 12.mp4', 'E:\\', 'Videos'),
    file('D:\\AI-Projects\\_research-data\\trading-desk\\notes.md', 'D:\\AI-Projects', 'Documents'),
    file('C:\\Users\\Owner\\Downloads\\BTB Play Store\\icon.png', 'C:\\Users\\Owner\\Downloads', 'Images'),
    file('C:\\Users\\Owner\\Downloads\\Bridges-to-Brilliance-Partnered-Consent-Form.docx', 'C:\\Users\\Owner\\Downloads', 'Documents'),
    file('C:\\Users\\Owner\\OneDrive\\Desktop\\driver llicense back.jpg', 'C:\\Users\\Owner\\OneDrive\\Desktop', 'Images'),
    file('C:\\Users\\Owner\\OneDrive\\Documents\\student report 240.docx', 'C:\\Users\\Owner\\OneDrive\\Documents', 'Documents', 5),
    file('C:\\Users\\Owner\\Downloads\\student report 240.docx', 'C:\\Users\\Owner\\Downloads', 'Documents', 5),
    file('E:\\Fortnite\\FortniteGame\\Content\\intro.mp4', 'E:\\', 'Videos'),
  ].map(line).join('\n') + '\nnot json\n');
  fs.writeFileSync(path.join(dir, 'fl-pc-repos.ndjson'), [
    { machine: 'fl-pc', path: 'D:\\AI-Projects\\retro-game-platform', remote: 'https://github.com/epondboys-dot/retro-game-platform.git', dirty: 0, ahead: 0 },
    { machine: 'fl-pc', path: 'E:\\lax-sixes', remote: 'https://github.com/epondboys-dot/lax-sixes.git', dirty: 2, ahead: 0 },
    { machine: 'fl-pc', path: 'E:\\cursor-lax-agents', remote: null, dirty: 0, ahead: null },
  ].map(line).join('\n'));
  fs.writeFileSync(path.join(dir, 'fl-pc-summary.ndjson'), line({ machine: 'fl-pc', root: 'E:\\', listed: 3, scanned: 11252 }));
  fs.writeFileSync(path.join(dir, 'claude.json'), JSON.stringify({ items: [{ title: 'Lawyer Packet: Retro', kind: 'Claude Doc', project: 'retro', url: 'https://claude.ai/artifact/YBrrFGeGUBs6oYfqyGffHJ', updated: '2026-10-05T20:23:07Z' },
    { title: 'Bad', url: 'https://evil.example/x' }] }));
  fs.writeFileSync(path.join(dir, 'other.ndjson'), line({ machine: 'nope' }));
  const s = sweep.summary(sweep.load(dir));
  assert.equal(s.total, 7);
  assert.equal(s.skipped, 1, 'game installs are left out');
  assert.deepEqual(Object.fromEntries(Object.entries(s.byProject).map(([k, p]) => [k, p.count])), { sixes: 1, trading: 1, bridges: 1 });
  assert.equal(s.private.count, 2);
  assert.deepEqual(s.private.files.map(f => f.name).sort(), ['Bridges-to-Brilliance-Partnered-Consent-Form.docx', 'driver llicense back.jpg']);
  assert.equal(s.unsorted.count, 2);
  assert.equal(s.dupes, 2);
  assert.deepEqual(s.repos.map(r => [r.state, r.ok, r.project]), [['all on GitHub', true, 'retro'], ['2 changed files not committed', false, 'sixes'], ['not on GitHub', false, 'sixes']]);
  assert.deepEqual(s.claude.map(c => c.title), ['Lawyer Packet: Retro']);
  assert.deepEqual(s.machines, [{ key: 'fl-pc', name: 'FL PC', files: 7, roots: [{ root: 'E:\\', listed: 3, scanned: 11252 }] }]);
  const t = sweep.text(s);
  assert.match(t, /7 work files on FL PC \(7\)/);
  assert.match(t, /Needs sorting: 2 · private-looking \(not copied\): 2/);
  assert.match(t, /E:\\lax-sixes \(2 changed files not committed\); E:\\cursor-lax-agents \(not on GitHub\)/);
  assert.match(sweep.text(null), /No file sweep yet/);
});

test('the PA PC inventory is saved from the worker output and merged in', () => {
  const out = ['Warning: noise', line({ type: 'file', machine: 'pa-pc', root: 'G:\\', path: 'G:\\AI-Projects\\content-engine-the-crease\\deck.pptx', name: 'deck.pptx', kind: 'Presentations', size: 9, mtime: '2026-12-01T00:00:00Z' }),
    line({ type: 'repo', machine: 'pa-pc', path: 'G:\\AI-Projects\\lax-sixes', remote: 'https://github.com/epondboys-dot/lax-sixes.git', dirty: 0, ahead: 3 }),
    line({ type: 'root', machine: 'pa-pc', root: 'G:\\', listed: 1, scanned: 400 })].join('\r\n');
  assert.equal(sweep.savePa(out, dir), 3);
  const s = sweep.summary(sweep.load(dir));
  assert.equal(s.byProject.crease.count, 1);
  assert.equal(s.byProject.crease.machines['pa-pc'], 1);
  assert.ok(s.repos.some(r => r.machine === 'pa-pc' && r.state === '3 commits not pushed'));
  assert.ok(s.machines.some(m => m.key === 'pa-pc' && m.roots[0].scanned === 400));
  assert.throws(() => sweep.savePa('PA PC inventory skipped: Not an allowed worker command', dir), /Not an allowed worker command/);
  assert.equal(sweep.summary(sweep.load(path.join(dir, 'missing'))), null);
});

test('Dec 16: engine and game installs on the PA PC are noise, project files are not', () => {
  const { NOISE } = require('../sweep');
  for (const p of ['G:\\UE_5.8\\Engine\\Plugins\\x\\icon.png', 'G:\\Ubisoft Game Launcher\\data\\loc\\a.txt', 'G:\\RogueCompany\\EasyAntiCheat\\Licenses\\LICENSE.txt',
    'G:\\OffTheGridLRLT8\\G01\\Content\\a.png', 'G:\\Fortnite\\FortniteGame\\Content\\a.png', 'D:\\Epic Games\\UE_5.4\\Engine\\b.wav'])
    assert.ok(NOISE.test(p), p);
  for (const p of ['G:\\AI-Projects\\lax-sixes\\Content\\Anim\\a.png', 'G:\\AI-Projects\\server-hub\\README.md', 'C:\\Users\\ebutc\\Documents\\Codex\\a.md'])
    assert.ok(!NOISE.test(p), p);
});
