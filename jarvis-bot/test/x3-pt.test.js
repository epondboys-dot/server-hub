require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'x3pt-'));
process.env.HOME = home; process.env.USERPROFILE = home;
const P = require('../x3-pt.js');

test('days and slots parse the way the owner talks', () => {
  const tue = '2026-12-08';
  assert.deepEqual(P.parseDays('thu-fri', tue), ['2026-12-10', '2026-12-11']);
  assert.deepEqual(P.parseDays('wed', tue), ['2026-12-09']);
  assert.deepEqual(P.parseDays('mon wed fri', tue), ['2026-12-09', '2026-12-11', '2026-12-14']);
  assert.deepEqual(P.parseDays('next week', tue), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  assert.deepEqual(P.parseDays('tomorrow', tue), ['2026-12-09']);
  assert.deepEqual(P.parseDays('dec 10', tue), ['2026-12-10']);
  assert.deepEqual(P.parseSlots('wed'), ['1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM']);
  assert.deepEqual(P.parseSlots('fri hourly with Dr. Andrew'), ['1:00 PM', '2:00 PM', '3:00 PM']);
  assert.deepEqual(P.parseSlots('sat 10am-12pm'), ['10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM']);
  assert.deepEqual(P.parseSlots('thu-fri'), ['1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM']);
});

test('times are New York wall clock, DST-safe', () => {
  assert.equal(new Date(P.etMs('2026-12-09', 13, 0)).toISOString(), '2026-12-09T18:00:00.000Z');
  assert.equal(new Date(P.etMs('2026-07-09', 13, 0)).toISOString(), '2026-07-09T17:00:00.000Z');
});

test('booking rules: first pick has it, waitlist, switch, cancel promotes, no past slots', () => {
  const post = { day: '2026-12-09', slots: ['1:00 PM', '1:30 PM'].map(time => ({ time, who: [] })) };
  const early = Date.parse('2026-12-09T12:00:00Z');
  assert.match(P.choose(post, { id: 'a', name: 'Ana' }, '0', early), /booked for \*\*1:00 PM/);
  assert.match(P.choose(post, { id: 'b', name: 'Ben' }, '0', early), /#1\*\* on its waitlist/);
  assert.match(P.choose(post, { id: 'a', name: 'Ana' }, '0', early), /already have 1:00 PM/);
  assert.match(P.choose(post, { id: 'a', name: 'Ana' }, '1', early), /booked for \*\*1:30 PM.*moved from 1:00 PM/);
  assert.deepEqual(post.slots.map(s => s.who.map(w => w.name)), [['Ben'], ['Ana']], 'switching freed 1:00; Ben moved up');
  assert.match(P.choose(post, { id: 'a', name: 'Ana' }, 'cancel', early), /Cancelled your 1:30 PM/);
  assert.match(P.choose(post, { id: 'c', name: 'Cy' }, 'cancel', early), /don't have a booking/);
  const late = Date.parse('2026-12-09T18:10:00Z');
  assert.match(P.choose(post, { id: 'c', name: 'Cy' }, '0', late), /already started/);
});

test('public post never shows names; picker has every slot plus cancel', () => {
  const post = { day: '2026-12-09', note: '', slots: [{ time: '1:00 PM', who: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }] }, { time: '1:30 PM', who: [] }] };
  const r = P.render(post), json = JSON.stringify(r);
  assert.ok(!/Ana|Ben/.test(json));
  assert.match(json, /Taken · 1 waiting/);
  assert.match(json, /1 of 2 open/);
  assert.deepEqual(r.components[0].components[0].options.map(o => o.value), ['0', '1', 'cancel']);
});

test('owner flow: preview, skip already-posted days, confirm posts and stores; reader gets names', async () => {
  P._reset();
  const sent = [];
  const client = { channels: { fetch: async () => ({ id: 'ch', send: async m => { sent.push(m); return { id: 'm' + sent.length }; } }) } };
  const ctx = { client, ptChannelId: 'ch', by: 'owner', existing: async () => new Set(['2026-12-10']) };
  const now = Date.parse('2026-12-08T22:00:00Z');
  const pv = await P.command('pt posts thu-fri', ctx, now);
  assert.match(pv, /PT posts preview/);
  assert.match(pv, /Fri, Dec 11/);
  assert.match(pv, /Skipping Thu, Dec 10/);
  assert.equal(sent.length, 0);
  assert.match(await P.command('confirm', ctx, now), /Posted Fri, Dec 11 \(6 slots\)/);
  assert.equal(sent.length, 1);
  const store = JSON.parse(fs.readFileSync(P.STORE(), 'utf8'));
  store.posts.m1.slots[0].who.push({ id: 'z', name: 'Zed' });
  fs.writeFileSync(P.STORE(), JSON.stringify(store));
  const got = P.posts().find(p => p.id === 'm1');
  assert.equal(got.day, '2026-12-11');
  assert.deepEqual(got.slots[0].who, ['Zed']);
  assert.equal(await P.command('confirm', ctx, now), null, 'nothing pending');
  assert.match(await P.command('pt posts', ctx, now), /PT posts: `pt posts thu-fri`/);
});

test('a pending Discord post cannot overlap another preview',async()=>{
  const gate=Promise.withResolvers();
  const now=Date.parse('2026-12-08T11:00:00Z');
  const ctx={ptChannelId:'ch',by:'owner',client:{channels:{fetch:async()=>gate.promise}},existing:async()=>new Set()};
  await P.command('pt post sat',ctx,now);
  const sending=P.command('confirm',ctx,now);
  assert.match(await P.command('pt post sat',ctx,now),/in progress/);
  gate.resolve({id:'ch',send:async()=>({id:'saturday'})});
  assert.match(await sending,/Posted Sat/);
});

test('invalid dates and times never silently switch to default slots',()=>{
  assert.deepEqual(P.parseDays('Feb 30','2026-12-08'),[]);
  assert.deepEqual(P.parseSlots('fri 10-12'),['10:00 AM','10:30 AM','11:00 AM','11:30 AM']);
  assert.deepEqual(P.parseSlots('wed 1:30pm-3pm'),['1:30 PM','2:00 PM','2:30 PM']);
  for(const s of ['wed 5pm-1pm','fri 13pm-4pm','wed 1:45pm-3pm','wed 15 minutes']) assert.deepEqual(P.parseSlots(s),[]);
});
test('a started booking cannot be moved and the waitlist cannot inherit a past slot',()=>{
  const post={day:'2026-12-09',slots:[{time:'1:00 PM',who:[{id:'a'},{id:'b'}]},{time:'2:00 PM',who:[]}]};
  const before=JSON.stringify(post);
  assert.match(P.choose(post,{id:'a'},'1',Date.parse('2026-12-09T18:10Z')),/started/);
  assert.equal(JSON.stringify(post),before);
});
test('confirm rechecks duplicates, binds owner and preserves bookings arriving during send',async()=>{
  fs.mkdirSync(path.dirname(P.STORE()),{recursive:true});
  fs.writeFileSync(P.STORE(),JSON.stringify({posts:{m1:{channelId:'ch',day:'2026-12-11',slots:[{time:'1:00 PM',who:[]},{time:'1:30 PM',who:[]}]}}}));
  const now=Date.parse('2026-12-08T22:00Z');
  const client={channels:{fetch:async()=>({id:'ch',send:async()=>{
    const db=JSON.parse(fs.readFileSync(P.STORE()));
    db.posts.m1.slots[1].who.push({name:'new',id:'2'});
    fs.writeFileSync(P.STORE(),JSON.stringify(db));
    return {id:'next'};
  }})}};
  let existing=new Set();
  const ctx={client,ptChannelId:'ch',by:'owner',existing:async()=>existing};
  await P.command('pt posts wed-thu',ctx,now);
  existing=new Set(['2026-12-10']);
  assert.match(await P.command('confirm',{...ctx,by:'other'},now),/another owner/);
  assert.match(await P.command('confirm',ctx,now),/Skipped Thu/);
  assert.deepEqual(P.posts('ch').find(p=>p.id==='m1').slots[1].who,['new']);
  assert.deepEqual(P.posts('other'),[]);
  fs.writeFileSync(P.STORE(),'{');
  assert.throws(()=>P.posts(),/storage invalid/);
});
