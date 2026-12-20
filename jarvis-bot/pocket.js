'use strict';
const fs=require('node:fs'),path=require('node:path');
const {verified,reviewGap,missingChecks}=require('./repair-evidence');
const {shortlist}=require('./next-step');
const {labels}=require('./project-flow');
const names={x3:'X3',hub:'Hub',retro:'Retro',trading:'Trading',bridges:'Bridges',
  'bridges-test':'Bridges test',sixes:'Sixes',crease:'Crease'};
const prefix='pocket:v1:';
const mentions={parse:[]};
function dashboardRequest(text){
  const request=text.trim().toLowerCase().replace(/^(?:hey )?jarvis[, ]+/,'')
    .replace(/^(?:please )?(?:(?:open|show|send|pull up)(?: me)? )?(?:(?:my|the|jarvis|project|mobile) ){0,2}/,'')
    .replace(/[.!?]+$/,'');
  if(request==='dashboard')return 'all';
  for(const [key,name] of Object.entries(names)){
    for(const alias of [key,name.toLowerCase()]){
      if(request===alias+' dashboard' || request==='dashboard for '+alias)return key;
    }
  }
  return null;
}

function taskRow(t,advice,now,waiting=false){
  const age=now-Math.max(...[t.created,t.approved,t.finished,t.pushed,t.merged].map(v=>Date.parse(v)||0));
  const checks=t.checkResults || [];
  const state=t.merged?'Merged':t.queued?'Queued':['working','building'].includes(t.status)?'Building':
    t.status==='planning'?'Planning':waiting?(t.status==='planned'?'Plan saved':'Review retry pending'):t.status==='planned'?'Plan ready':
    ['failed','interrupted'].includes(t.status)?'Stopped':t.empty?'No edits':
    checks.some(c=>c.status!=='passed')?'Check issue':missingChecks(t).length?'Missing results':reviewGap(t)?'Review needed':
    t.pushed || t.status==='pushed'?'Pushed':verified(t)&&t.workflow.checks.some(k=>k!=='patch')?'Checks passed':'Verify behavior';
  const detail=checks.filter(c=>Object.hasOwn(labels,c.key)).map(c=>labels[c.key]+' '+
    (['passed','failed','running'].includes(c.status)?c.status:'unverified')+
    (Number.isSafeInteger(c.passed)&&c.passed>0?' ('+c.passed+' passed)':'')).slice(0,6);
  const missing=missingChecks(t);
  if(missing.length)detail.push('Missing results for '+missing.slice(0,6).map(k=>Object.hasOwn(labels,k)?labels[k]:'unknown check').join(', '));
  if(t.reviewRequired || t.review || reviewGap(t))detail.push(reviewGap(t)?'Review outstanding':'Review clear');
  if(t.workflow?.checks?.length && t.workflow.checks.every(k=>k==='patch'))detail.push('Patch only. Behavior unverified.');
  if(typeof t.checkedHead==='string' && /^[a-f0-9]{40}$/.test(t.checkedHead))detail.push('Checked '+t.checkedHead.slice(0,7));
  if(t.merged && t.checkedHead && t.checkedHead!==t.mergedHead)detail.push('Merged revision unverified');
  if(age>=0 && age<now)detail.push(age<3600000?'Updated within the hour':'Updated '+Math.floor(age/3600000)+'h ago');
  return [t.id,state,[advice,...detail].filter(Boolean).join(' · ')];
}

// Derive recent milestones from stored timestamps, never from a model's summary.
function timeline(rows,name,now){
  const events=[];
  for(const t of rows){
    const add=(field,label)=>{
      const value=t[field];
      if(typeof value!=='string' || !/^\d{4}-\d\d-\d\dT/.test(value))return;
      const time=Date.parse(value);
      if(time<=now && time>now-7*86400000)events.push([time,name,t.id,label]);
    };
    add('merged','Merge recorded');
    add('pushed','Branch pushed');
    if(t.status==='failed')add('finished','Task failed');
    if(t.status==='interrupted')add('finished','Task interrupted');
    if(t.status==='done')add('finished',t.empty?'No edits recorded':
      t.checkResults?.some(c=>c.status!=='passed')?'Check issue recorded':
      verified(t) && t.workflow.checks.some(k=>k!=='patch')?'Work finished · checks verified':'Work finished');
    add('approved','Work authorized');
    add('created','Task created');
  }
  return events.sort((a,b)=>b[0]-a[0]).slice(0,12);
}

// Only fixed UI text and validated numeric fields leave the bot. Never serialize a task.
function snapshot(tasks,channel,user,now=Date.now(),history=false){
  if(!channel || !user)throw Error('Missing scope');
  const {goals,used,limit}=tasks.autopilot.dashboard(channel,user);
  const rows=tasks.allTasks().filter(t=>t.channel===channel && t.kind==='plan' && t.profile==='owner' &&
    typeof t.id==='string' && /^T\d{1,12}$/.test(t.id) && !t.dismissed && !t.cancelRequested &&
    !['superseded','discarded','cancelled'].includes(t.status));
  const projects=Object.entries(names).map(([key,name])=>{
    const scoped=rows.filter(t=>tasks.projectAliases[t.repo]===key);
    const picks=shortlist(scoped,{waiting:tasks.autopilot.waitingForIdle,now});
    const goal=goals[key];
    const active=picks.filter(p=>p.priority===5);
    const visible=picks.slice(0,4);
    if(active.length && !visible.includes(active[0]))visible[3]=active[0];
    const items=visible.map(p=>taskRow(p.task,p.advice,now,p.priority===5));
    const decisions=picks.filter(p=>p.priority<5).slice(0,4).map(p=>taskRow(p.task,p.advice,now));
    const merged=scoped.filter(t=>t.merged).sort((a,b)=>Date.parse(b.merged)-Date.parse(a.merged))[0];
    if(merged)items.push(taskRow(merged,'Last recorded merge. Deployment unverified.',now));
    const phase=goal?.phase || 'No personal goal';
    const goalAdvice={
      'Verify prerequisite':'Verify the prerequisite before continuing.',
      'Completion reported':'Check '+(goal?.id || 'the result')+' before confirming completion.',
      'Awaiting merge':'Review the pending merge.',
      'Cycle limit reached':'Review progress before extending the goal.',
      'Paused':'Review why the goal paused before resuming.',
      'Expired':'Decide whether to renew the goal.',
      'Needs attention':'Check the goal status in HQ.'
    }[phase];
    const lead=picks[0]?.priority===5 && goalAdvice?null:picks[0];
    const headline=lead?name+' · '+items[0][0]+' · '+items[0][1]:name+' · '+phase;
    const information={
      'Owner verified':'You verified this completion. Dependent goals follow their own limits.',
      'Waiting for budget':limit?'Waiting for a paid attempt to become available.':'Automatic paid attempts are disabled.',
      'Waiting on other work':'Waiting for another task or prerequisite.',
      'Ready for idle time':'Ready for the next available work slot.',
      'Running':'Work is in progress.',
      'Activity unconfirmed':'Saved activity only. Check Discord for current progress.',
      'Retry pending':'Waiting to retry when idle.'
    }[phase];
    const brief=lead?.advice || goal?.advice || goalAdvice || information || (merged?'No recent open plans. Last recorded merge is '+merged.id+'.':'No recent open plans in HQ.');
    const cycles=goal?.cycles;
    items.push(['Autopilot',phase,cycles==null?'No cycle count available.':cycles+' of 3 cycles used.'+(goal?.advice?' '+goal.advice:'')]);
    const recent=scoped.filter(t=>Date.parse(t.finished)>now-7*86400000 && Date.parse(t.finished)<=now &&
      ['done','failed','interrupted'].includes(t.status) && t.workflow?.checks?.some(k=>k!=='patch'));
    if(recent.length){
      const passed=recent.filter(verified);
      items.push(['Last 7 days',passed.length+'/'+recent.length+' verified',
        passed.filter(t=>t.merged).length+' verified and merged. Counts exclude patch-only checks.']);
    }
    // Classify the visible task cards from the original evidence. A merged
    // label alone says nothing about test results on the merged revision.
    const checks=history?[...visible.map(p=>p.task),...(merged?[merged]:[])].flatMap(t=>{
      const issue=['failed','interrupted'].includes(t.status) || missingChecks(t).length ||
        t.checkResults?.some(c=>['failed','unverified','stopped'].includes(c.status)) ||
        t.merged && t.checkedHead && t.mergedHead!==t.checkedHead;
      const pass=verified(t) && t.workflow.checks.some(k=>k!=='patch');
      return issue || pass || t.checkResults?.length?[[t.id,issue?'failed':pass?'passed':'pending']]:[];
    }):[];
    return {key,name,checks,priority:lead?.priority??(goalAdvice?3:active.length || phase==='Running'?5:6),
      decisions,events:history?timeline(scoped,name,now):[],status:lead?items[0][1]:phase,view:[phase,headline,brief,...items]};
  });
  const budget=used+'/'+limit+' paid autopilot attempts in 24h';
  const ranked=projects.slice().sort((a,b)=>a.priority-b.priority);
  const attention=ranked.filter(p=>p.priority<5);
  const pending=ranked.find(p=>p.priority===5);
  const summary={key:'all',name:'Overview',events:projects.flatMap(p=>p.events).sort((a,b)=>b[0]-a[0]).slice(0,12),
    decisions:attention.map(p=>p.decisions.length?
      [p.name+' · '+p.decisions[0][0],...p.decisions[0].slice(1)]:[p.name,p.status,p.view[2]]),
    view:['Owner HQ',attention.length?
    attention.length+' project'+(attention.length===1?'':'s')+' to review':pending?'Work in progress or queued':'No recent decisions',
    attention.length || pending?ranked[0].view[1]+'. '+ranked[0].view[2]:'No recent open plans need your review. Check individual goal states.',
    ...ranked.map(p=>[p.name,p.status,p.view[1]+'. '+p.view[2]]),
    ['Paid attempts',used+'/'+limit,budget]]};
  return {now,budget,projects:[summary,...projects]};
}

function render(data,selected='all',until=0){
  const page=data.projects.find(p=>p.key===selected);
  if(!page)throw Error('Unknown project');
  const [phase,title,description,...items]=page.view;
  const embed={title,description:phase+' · '+description,color:0x53d8bd,
    fields:items.map(([name,label,value])=>({name:name+' · '+label,value})),
    timestamp:new Date(data.now).toISOString(),footer:{text:'HQ snapshot · '+data.budget}};
  if(until)embed.description+='\nWatching for changes until <t:'+Math.floor(until/1000)+':t>. Refresh or change project to stop.';
  return {allowedMentions:mentions,embeds:[embed],components:[
    {type:1,components:[{type:3,custom_id:prefix+'select',placeholder:'View a project',
      options:data.projects.map(p=>({label:p.name,value:p.key,default:p===page}))}]},
    {type:1,components:[
      {type:2,style:1,label:'Refresh',custom_id:prefix+'refresh:'+page.key},
      {type:2,style:2,label:'Hear briefing',custom_id:prefix+'audio:'+page.key},
      {type:2,style:2,label:'Save copy',custom_id:prefix+'save:'+page.key}
    ]},
    {type:1,components:[
      {type:2,style:2,label:until?'Stop watching':'Watch for 5 min',custom_id:prefix+(until?'stop:':'watch:')+page.key},
      {type:2,style:2,label:'What changed?',custom_id:prefix+'history:'+page.key},
      {type:2,style:2,label:'Review',custom_id:prefix+'review:'+page.key}
    ]}
  ]};
}
function offline(data,key){
  const page=data.projects.find(p=>p.key===key);
  if(!page)throw Error('Unknown project');
  const pages=[page,...data.projects.filter(p=>p!==page)];
  const safe=x=>JSON.stringify(x).replaceAll('<','\\u003c');
  const values='const snapshot='+safe(data.now)+';\nconst names='+safe(pages.map(p=>p.name))+
    ';\nconst examples='+safe(pages.map(p=>p.view))+';\nconst timelines='+safe(pages.map(p=>p.events))+';';
  const file=path.join(__dirname,'jarvis-mobile.html');
  const html=fs.readFileSync(fs.existsSync(file)?file:path.join(__dirname,'../docs/jarvis-mobile.html'),'utf8');
  const block=/\/\* BEGIN DATA \*\/[\s\S]*?\/\* END DATA \*\//;
  if(!block.test(html))throw Error('Dashboard template unavailable');
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const fallback='<body><noscript><style>main{display:none}</style><section><h1>Offline HQ snapshot</h1>'+
    new Date(data.now).toISOString()+' · Refresh in Discord.'+
    pages.map(p=>'<h2>'+escape(p.view[1])+'</h2><p>'+escape(p.view[2])+'</p>').join('')+'</section></noscript>';
  return Buffer.from(html.replace(block,()=>values).replace('<main>',()=>fallback+'<main>')
    .replace('Pocket preview','HQ snapshot').replace('Preview · sample data','HQ snapshot')
    .replace('This preview uses invented examples. No server connection or commands.','Offline HQ snapshot.'));
}
function briefing(data,key){
  const page=data.projects.find(p=>p.key===key);
  const [phase,title,brief]=page.view;
  return [title,brief,key!=='all' && !title.endsWith(phase) && 'Autopilot. '+phase,
    key==='all' && data.budget.replace('/',' of ')].filter(Boolean).join('. ').replace(/ · /g,'. ').replace(/\.{2,}/g,'.');
}
function create(tasks,channel,owners,speak=require('./briefing-audio').synthesize){
  let speaking=false;
  const authorized=(id,target)=>channel && target===channel && owners.includes(id);
  const watches=new Map();
  async function changeView(i,selected,start){
    const user=i.user.id;
    const previous=watches.get(user);
    if(previous && previous.message!==i.message.id){
      if(start)return i.reply({flags:64,content:'Already watching another dashboard. Stop it or wait up to five minutes.'});
      return i.update(render(snapshot(tasks,channel,user),selected));
    }
    if(previous)clearTimeout(previous.timer);
    const session={message:i.message.id};
    const pending=previous?.pending;
    watches.set(user,session);
    const current=()=>watches.get(user)===session;
    const close=()=>{if(current())watches.delete(user);};
    const until=start?Date.now()+300000:0;
    let last;
    async function refresh(first){
      if(!current() || !authorized(user,i.channelId)){close();return;}
      try{
        const data=snapshot(tasks,channel,user);
        const live=data.now<until;
        const card=render(data,selected,live?until:0);
        const signature=JSON.stringify(data.projects.find(p=>p.key===selected).view)+data.budget;
        if(first || !live || last!==signature){
          session.pending=first && !pending?i.update(card):i.editReply(card);
          await session.pending;
          session.pending=null;
          last=signature;
        }
        if(!current() || !live){close();return;}
        session.timer=setTimeout(()=>refresh(false),Math.min(15000,Math.max(0,until-Date.now())));
        session.timer.unref?.();
      }catch(error){
        close();
        if(first)throw error;
      }
    }
    if(pending){
      // A late edit must finish before we change the selected project.
      session.pending=pending;
      try{await i.deferUpdate();}catch(error){close();throw error;}
      await pending.catch(()=>{});
    }
    return refresh(true);
  }
  const launcher=(target,key='all')=>channel && target===channel && (key==='all'||Object.hasOwn(names,key))?{components:[{type:1,components:[
    {type:2,style:1,label:'Open dashboard',custom_id:prefix+'open'+(key==='all'?'':':'+key)}
  ]}]}:{};
  return {
    launcher,
    async open(msg,key='all'){
      if(!authorized(msg.author.id,msg.channelId) || msg.author.bot || msg.attachments.size)return;
      return msg.channel.send({content:'**Jarvis HQ** · Open your private project dashboard.',
        allowedMentions:mentions,...launcher(msg.channelId,key)});
    },
    async interact(i){
      if(!i.customId?.startsWith(prefix))return false;
      const deny=content=>i.reply({flags:64,content,allowedMentions:mentions});
      if(!authorized(i.user.id,i.channelId) || i.user.bot || !i.message?.author?.id ||
        i.message.author.id!==i.client.user.id){
        await deny('Only an owner in Jarvis HQ can use this dashboard.');
        return true;
      }
      const action=i.customId.slice(prefix.length);
      if((action==='open' || action.startsWith('open:') && Object.hasOwn(names,action.slice(5))) && i.isButton?.()){
        await i.reply({...render(snapshot(tasks,channel,i.user.id),action.slice(5)||'all'),flags:64});
        return true;
      }
      if(!i.message.flags?.has?.(64)){
        await deny('Open a new private dashboard in HQ.');
        return true;
      }
      const [verb,key,...extra]=action.split(':');
      const select=action==='select' && i.isStringSelectMenu?.() && i.values?.length===1;
      const selected=select?i.values[0]:key;
      if((!select && (!i.isButton?.() || !['save','refresh','audio','watch','stop','history','review'].includes(verb) || extra.length)) ||
        typeof selected!=='string' || (selected!=='all' && !Object.hasOwn(names,selected))){
        await deny('Open a new dashboard in HQ.');
        return true;
      }
      if(!['audio','save','history','review'].includes(verb)){
        await changeView(i,selected,verb==='watch');
        return true;
      }
      const data=snapshot(tasks,channel,i.user.id,Date.now(),verb==='save'||verb==='history');
      if(verb==='review'){
        const page=data.projects.find(p=>p.key===selected);
        const fields=page.decisions.map(([name,state,why])=>{
          const id=name.match(/\bT\d+$/)?.[0];
          return {name:name+' · '+state,value:why.slice(0,580)+(id?'\nInspect in HQ with `details '+id+'`.':'')};
        });
        if(!fields.length && page.priority<5)fields.push({name:page.status,value:page.view[2]});
        await i.reply({flags:64,allowedMentions:mentions,embeds:[{
          title:page.name+' · Review',timestamp:new Date(data.now).toISOString(),color:0x53d8bd,
          description:fields.length?(selected==='all'?'First decision per project. Select a project for more.':'Up to four recent decisions.'):'No recent decisions here.',
          fields,footer:{text:'Read only · Saved checks cannot confirm the current branch or deployment'}
        }]});
      }else if(verb==='history'){
        const page=data.projects.find(p=>p.key===selected);
        const lines=page.events.map(([time,name,id,label])=>
          '<t:'+Math.floor(time/1000)+':R> · **'+name+' '+id+'** · '+label);
        await i.reply({flags:64,allowedMentions:mentions,embeds:[{
          title:page.name+' · Last 7 days',color:0x53d8bd,timestamp:new Date(data.now).toISOString(),
          description:lines.join('\n') || 'No dated HQ plan activity recorded in the last seven days.',
          footer:{text:'Up to 12 recorded milestones · Merge does not verify deployment'}
        }]});
      }else if(verb==='audio'){
        if(speaking){await deny('A briefing is being prepared. Try again shortly.');return true;}
        speaking=true;
        try{
          await i.deferReply({flags:64});
          const content=briefing(data,selected);
          let attachment;
          try{attachment=await speak(content);}catch{/* Text remains available when the local voice is unavailable. */}
          if(authorized(i.user.id,i.channelId))await i.editReply({allowedMentions:mentions,
            content:attachment?content:'Local voice unavailable. '+content,
            files:attachment?[{attachment,name:'jarvis-briefing.mp3'}]:[]});
        }finally{speaking=false;}
      }else if(verb==='save'){
        await i.reply({flags:64,content:'All HQ projects · offline copy. Keep this file private. Open it in a browser for local read-aloud.',
          allowedMentions:mentions,files:[{attachment:offline(data,selected),name:'jarvis-hq.html'}]});
      }
      return true;
    }
  };
}
module.exports={snapshot,render,offline,briefing,create,dashboardRequest};
