require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'x3admin-'));
process.env.HOME = home; process.env.USERPROFILE = home;
const A = require('../x3-admin.js');
const R = require('../x3-admin-run.js');

const ctx = () => ({
  channels: [
    { id: '100000000000000001', name: '📣│announcements', type: 0, parentId: '100000000000000009' },
    { id: '100000000000000002', name: '💬│general', type: 0, parentId: '100000000000000009' },
    { id: '100000000000000003', name: '🩺│pt-schedule', type: 0, parentId: '100000000000000009' },
    { id: '100000000000000004', name: 'pt-archive', type: 0, parentId: null },
    { id: '100000000000000009', name: 'START HERE', type: 4, parentId: null }],
  roles: [{ id: '200000000000000001', name: 'Staff', position: 2 }, { id: '200000000000000002', name: 'Raid-Helper', managed: true, position: 3 },
    { id: '200000000000000003', name: 'Owner', admin: true, position: 4 }, { id: '200000000000000004', name: 'Top', position: 9 }],
  everyone: { id: '300000000000000000', name: '@everyone', everyone: true },
  members: [{ id: '400000000000000001', name: 'Mike', kind: 'member' }, { id: '400000000000000002', name: 'Evan', kind: 'member' }, { id: '400000000000000003', name: 'Apollo', bot: true, kind: 'member' }],
  me: { topRole: 5 }, ownerIds: ['400000000000000002'], protect: ['100000000000000003']
});

test('names resolve with emoji and separators ignored; ambiguity is reported', () => {
  const c = ctx();
  assert.equal(A.pick(c.channels, 'general', 'channel').id, '100000000000000002');
  assert.equal(A.pick(c.channels, '#pt-schedule', 'channel').id, '100000000000000003');
  assert.equal(A.pick(c.channels, '<#100000000000000001>', 'channel').id, '100000000000000001');
  assert.match(A.pick(c.channels, 'pt', 'channel'), /several/);
  assert.match(A.pick(c.channels, 'nope', 'channel'), /No channel/);
});

test('validation enforces the hard limits', () => {
  const { steps, errors } = A.validate([
    { op: 'perm.set', channel: 'general', target: '@everyone', deny: ['send'] },
    { op: 'perm.set', channel: 'general', target: 'Staff', allow: ['administrator'] },
    { op: 'perm.set', channel: 'general', target: 'Raid-Helper', allow: ['send'] },
    { op: 'role.add', member: 'Mike', role: 'Owner' },
    { op: 'role.add', member: 'Mike', role: 'Top' },
    { op: 'role.add', member: 'Evan', role: 'Staff' },
    { op: 'member.timeout', member: 'Apollo', minutes: 5 },
    { op: 'channel.delete', channel: 'pt-schedule' },
    { op: 'kick', member: 'Mike' },
    { op: 'role.add', member: 'Mike', role: 'Staff' }], ctx());
  assert.deepEqual(steps.map(s => s.op), ['perm.set', 'role.add']);
  assert.deepEqual(steps[0].deny, ['SendMessages']);
  assert.equal(errors.length, 8);
  assert.match(errors.join('\n'), /Unknown permission: administrator/);
  assert.match(errors.join('\n'), /belongs to a bot|bot or admin role/);
  assert.match(errors.join('\n'), /above my own role/);
  assert.match(errors.join('\n'), /That's you/);
  assert.match(errors.join('\n'), /won't delete/);
  assert.match(errors.join('\n'), /Unknown step "kick"/);
});

test('preview is plain English and flags steps that cannot be undone', () => {
  const { steps } = A.validate([{ op: 'channel.lock', channel: 'general' }, { op: 'msg.post', channel: 'announcements', text: 'Gym closed Friday' }, { op: 'channel.delete', channel: 'pt-archive' }], ctx());
  const p = A.preview(steps, []);
  assert.match(p, /Lock #💬│general/);
  assert.match(p, /Post in #📣│announcements:\n> Gym closed Friday/);
  assert.match(p, /⚠️ Delete #pt-archive/);
  assert.match(p, /can't be undone/);
});

function fakeGuild() {
  const ow = new Map(), sent = [];
  const chans = ctx().channels.map(c => ({ ...c }));
  for (const c of chans) {
    c.permissionOverwrites = {
      cache: { get: id => { const o = ow.get(c.id)?.get(id); return o && { allow: { toArray: () => [...o.allow] }, deny: { toArray: () => [...o.deny] } }; }, values: () => [] },
      edit: async (id, flags) => { const m = ow.get(c.id) || new Map(); ow.set(c.id, m); const o = m.get(id) || { allow: new Set(), deny: new Set() };
        for (const [f, v] of Object.entries(flags)) { o.allow.delete(f); o.deny.delete(f); if (v === true) o.allow.add(f); if (v === false) o.deny.add(f); } m.set(id, o); }
    };
    c.send = async ({ content }) => { const m = { id: '5' + String(sent.length).padStart(17, '0'), content, channel: c.id }; sent.push(m); return m; };
    c.messages = { fetch: async id => ({ id, delete: async () => { const i = sent.findIndex(s => s.id === id); if (i >= 0) sent.splice(i, 1); } }) };
  }
  const roles = ctx().roles.map(r => ({ ...r, managed: !!r.managed, permissions: { has: () => !!r.admin } }));
  const g = {
    id: '300000000000000000',
    roles: { fetch: async id => id ? roles.find(r => r.id === id) : new Map(roles.map(r => [r.id, r])), everyone: { id: '300000000000000000' }, cache: new Map() },
    channels: { fetch: async id => id ? chans.find(c => c.id === id) : new Map(chans.map(c => [c.id, c])) },
    members: { fetchMe: async () => ({ roles: { highest: { position: 5 } } }), search: async () => new Map(), fetch: async () => { throw new Error('none'); } }
  };
  return { g, ow, sent };
}

test('admin flow: plan -> preview -> confirm -> audit -> undo', async () => {
  R._reset();
  const { g, ow, sent } = fakeGuild(), client = { user: { id: '999999999999999999' } };
  const plan = async () => ({ question: '', steps: [{ op: 'channel.lock', channel: 'general' }, { op: 'msg.post', channel: 'announcements', text: 'Gym closed Friday' }] });
  const by = '400000000000000002';
  const p = await R.handle(client, g, 'admin lock general and announce the closure', by, {}, { plan, ownerIds: [by] });
  assert.match(p, /X3 admin plan/);
  assert.equal(sent.length, 0, 'nothing happens before confirm');
  const done = await R.handle(client, g, 'confirm', by, {});
  assert.match(done, /Locked #💬│general/);
  assert.match(done, /Posted in #📣│announcements/);
  assert.ok(ow.get('100000000000000002').get('300000000000000000').deny.has('SendMessages'));
  assert.equal(sent.length, 1);
  const log = fs.readFileSync(path.join(home, 'hub', 'x3-admin.jsonl'), 'utf8');
  assert.match(log, /announce the closure/);
  const u = await R.handle(client, g, 'undo admin', by, {});
  assert.match(u, /Undo plan/);
  assert.match(await R.handle(client, g, 'confirm', by, {}), /Delete the message I posted/);
  assert.equal(sent.length, 0);
  assert.ok(!ow.get('100000000000000002').get('300000000000000000').deny.has('SendMessages'));
  assert.equal(await R.handle(client, g, 'undo admin', by, {}), 'Nothing I can undo.');
});

test('cancel and non-admin text', async () => {
  R._reset();
  const { g } = fakeGuild(), client = { user: { id: '9' } };
  assert.equal(await R.handle(client, g, 'what time is it', '1', {}), null);
  assert.equal(await R.handle(client, g, 'confirm', '1', {}), null, 'confirm with nothing pending is not ours');
  await R.handle(client, g, 'admin lock general', '1', {}, { plan: async () => ({ question: '', steps: [{ op: 'channel.lock', channel: 'general' }] }) });
  assert.match(await R.handle(client, g, 'cancel', '1', {}), /Nothing changed/);
  assert.match(await R.handle(client, g, 'admin do a barrel roll', '1', {}, { plan: async () => ({ question: 'What should change?', steps: [] }) }), /What should change/);
});

test('picked channel and role links are turned back into names before planning', async () => {
  R._reset();
  const { g } = fakeGuild(), client = { user: { id: '9' } };
  let seen = '';
  await R.handle(client, g, 'admin post "test" in <#100000000000000002> for <@&200000000000000001>', '1', {}, { plan: async q => { seen = q; return { question: '', steps: [] }; } });
  assert.equal(seen, 'post "test" in #💬│general for Staff');
});

test('learning: confirmed requests become examples; save/run/list/forget routines; undone work is not learned', async () => {
  R._reset();
  const { g, sent } = fakeGuild(), client = { user: { id: '9' } }, by = '400000000000000002';
  let hints = [];
  const plan = async (q, ctx, cfg, hint) => { hints.push(hint || ''); return { question: '', steps: [{ op: 'msg.post', channel: 'announcements', text: q.includes('Friday') ? 'Closed Friday' : 'Open Saturday' }] }; };
  await R.handle(client, g, 'admin announce closed Friday', by, {}, { plan, ownerIds: [by] });
  await R.handle(client, g, 'confirm', by, {});
  assert.doesNotMatch(R.examples(), /announce closed Friday/, "announcement content stays out of automatic learning");
  assert.match(await R.handle(client, g, 'admin save last as Closure Notice', by, {}), /Saved routine \*\*closure-notice\*\*/);
  assert.match(await R.handle(client, g, 'admin routines', by, {}), /closure-notice/);
  const again = await R.handle(client, g, 'admin run closure-notice', by, {}, { plan, ownerIds: [by] });
  assert.match(again, /Routine \*\*closure-notice\*\*[\s\S]*Closed Friday/, 'run without changes reuses the saved steps');
  await R.handle(client, g, 'cancel', by, {});
  hints = [];
  await R.handle(client, g, 'admin run closure notice but say open Saturday', by, {}, { plan, ownerIds: [by] });
  assert.match(hints[0], /saved routine "closure-notice"/);
  await R.handle(client, g, 'cancel', by, {});
  await R.handle(client, g, 'undo admin', by, {}); await R.handle(client, g, 'confirm', by, {});
  assert.equal(R.confirmed().length, 0, 'undone work is not an example');
  assert.match(await R.handle(client, g, 'admin forget closure notice', by, {}), /Forgot/);
  assert.equal(sent.length, 0);
});

test('a role already assigned is not removed by undo; administrator grants rejected at execution',async()=>{
  const {g}=fakeGuild();
  const role=ctx().roles[0];
  g.members.fetch=async()=>({user:{bot:false},roles:{cache:new Set([role.id])}});
  const step={op:'role.add',member:{id:'m'},role};
  assert.equal((await R.runStep({},g,step)).undo,undefined);
  g.roles.fetch=async()=>({permissions:{has:()=>true}});
  await assert.rejects(R.runStep({},g,step),/changed/);
});
test('admin confirmation is bound to initiator and server',async()=>{
  R._reset();
  const {g,sent}=fakeGuild(), client={user:{id:'9'}};
  await R.handle(client,g,'admin post notice','1',{}, {plan:async()=>({steps:[{op:'msg.post',channel:'announcements',text:'notice'}]})});
  assert.match(await R.handle(client,g,'confirm','2',{}),/another owner/);
  assert.match(await R.handle(client,{...g,id:'other'},'confirm','1',{}),/another owner/);
  assert.equal(sent.length,0);
  await R.handle(client,g,'cancel','1',{});
});
