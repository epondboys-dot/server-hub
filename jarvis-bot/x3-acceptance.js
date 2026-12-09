'use strict';
const schedule = require('./x3-schedule');
const staff = require('./x3-staff');
const pt = require('./x3-pt');

async function run(client, cfg, guildId, load = schedule.load, answer = staff.answer) {
  const started = Date.now();
  const parsed = schedule.parsePT({id:'fixture',author:'Raid-Helper',at:Date.UTC(2026,11,8),embeds:[{
    title:'PT Wed Dec 9',description:'1:00 PM\n100%\n1:30 PM\n0%\nuntil: <t:1797033600>',footer:'',fields:[]
  }]},{});
  const date = parsed?.day==='2026-12-09';
  const slots = parsed?.slots.length===2 && parsed.slots[0].who.length===1 && parsed.slots[1].who.length===0;
  const booking = {day:'2026-12-09',slots:[{time:'1:00 PM',who:[]}]};
  for (const id of ['first','next']) pt.choose(booking,{id,name:id},'0',0);
  pt.choose(booking,{id:'first'},'cancel',0);
  const promoted = booking.slots[0].who.length===1 && booking.slots[0].who[0].id==='next';
  const refusal = await staff.answer('Jarvis, what PT slots are open?',false,null,cfg,{
    schedule:async()=>{throw Error('fixture unavailable');}, ask:async()=>'unverified'
  });
  const checks = {'PT date':date,'occupied and open slots':slots,'waitlist promotion':promoted,'missing schedule refusal':/unavailable/i.test(refusal)};
  const lines = ['X3 fixture checks ('+(Date.now()-started)+' ms)',...Object.entries(checks).map(([k,v])=>k+' '+(v?'PASS':'FAIL'))];
  const direct = await staff.answer('Jarvis, which PT slots are open tomorrow?',false,null,cfg,{
    now:Date.UTC(2026,11,8,18), ptDay:async()=>({posts:[parsed].filter(Boolean),guildId:'fixture',channelId:'fixture'})
  });
  lines.push('Direct PT availability on fixture: '+(direct.includes('1:30 PM') && !direct.includes('1:00 PM')?'PASS':'FAIL'));
  const modelStart = Date.now();
  try {
    const answerText = await answer('Jarvis, which PT slot is open? Reply with only the open time.',false,null,cfg,{
      schedule:async()=>'Posted PT schedule: 1:00 PM occupied, 1:30 PM open.'
    });
    const times = String(answerText).match(/\b\d{1,2}:\d{2}\b/g) || [];
    const pass = times.length===1 && times[0]==='1:30';
    lines.push('Local staff answer on fixture: '+(pass?'PASS':'check answer format or accuracy')+' ('+(Date.now()-modelStart)+' ms)');
  } catch { lines.push('Local staff answer unavailable ('+(Date.now()-modelStart)+' ms)'); }
  const live = Date.now();
  let snapshot;
  try { snapshot = await load(client,cfg); }
  catch { return [...lines,'Live schedule read failed. Verify channel access on Jarvis.'].join('\n'); }
  const {posts,problems} = snapshot;
  lines.push('Live schedule read ('+(Date.now()-live)+' ms): '+posts.sessions.length+' sessions, '+posts.pt.length+' PT posts.');
  // Name the actual problem (owner channel only); the loader's messages say which channel or store failed and how to fix it.
  if (problems.length) lines.push('Live read incomplete:', ...problems.map(p=>'- '+String(p).slice(0,200)));
  const channel = cfg.X3_PT_CHANNEL || schedule.DEFAULTS.pt;
  const today = schedule.dayKey(Date.now());
  const recent = [...posts.pt].sort((a,b)=>Math.abs(Date.parse(a.day)-Date.parse(today))-Math.abs(Date.parse(b.day)-Date.parse(today))).slice(0,3);
  for (const p of recent) {
    const times = occupied => p.slots.filter(s=>Boolean(s.who.length)===occupied).map(s=>s.time).join(', ') || 'none';
    lines.push(p.day+' open: '+times(false)+' | occupied: '+times(true)+' | <https://discord.com/channels/'+guildId+'/'+channel+'/'+p.id+'>');
  }
  lines.push(recent.length?'Compare the dates and slots with the linked posts to verify the live result.':'Live PT verification pending a readable PT post.');
  return lines.join('\n');
}
module.exports = {run};
