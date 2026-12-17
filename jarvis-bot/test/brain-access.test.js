'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const brain=require('../brain-access');

test('every configured owner account can open the brain; the view follows whoever opened it',async t=>{
  let service;const viewers=[];
  const domain='jarvis.example.ts.net';
  const b=brain.create({owners:['bdev','h4mma'],channel:'hq',domain,port:0,
    read:async viewer=>{viewers.push(viewer);return {projects:[]};},
    start:async opts=>{service=await require('../local-console').start(opts);await opts.read();return service;}});
  t.after(()=>service?.close());
  assert.equal(await b.command('open my brain','stranger','hq'),null);
  assert.equal(await b.command('open my brain','h4mma','elsewhere'),null);
  assert.match(await b.command('Open my brain','h4mma','hq'),/Open the \[Jarvis brain\]/);
  assert.deepEqual(viewers,['h4mma']);
  assert.match(await b.command('pair brain 0123456789','bdev','hq'),/No matching request/);
  assert.match(await b.command('close brain','bdev','hq'),/closed/);
});

test('private brain requires an owner in HQ and a tailnet DNS name',async()=>{
  const b=brain.create({owner:'me',channel:'hq',domain:'jarvis.example.ts.net/redirect'});
  assert.equal(await b.command('open my brain','other','hq'),null);
  assert.equal(await b.command('open my brain','me','elsewhere'),null);
  assert.match(await b.command('Jarvis, show me the visual Jarvis brain!','me','hq'),/setup-brain/);
  assert.equal(brain.openRequest('show my mobile dashboard'),false);
  assert.equal(brain.openRequest('open brain then merge 20'),false);
});

test('bounded single-use challenges and expiring paired sessions',()=>{
  let time=0;
  const s=brain.sessions(()=>time);
  const {code,key}=s.issue('me');
  for(let i=1;i<32;i++)assert.ok(s.issue('me'));
  assert.equal(s.issue('me'),null);
  assert.ok(s.approve(code));
  assert.equal(s.approve(code),false);
  time=120000;
  assert.equal(s.get(key,'me').active,true);
  assert.equal(s.get(key,'other'),null);
  const pending=s.issue('me');
  time+=120000;
  assert.equal(s.approve(pending.code),false);
  time=1800000;
  assert.equal(s.get(key,'me'),null);
});

test('loopback behind Serve checks origin, identity, tab and HQ approval before reading',async t=>{
  let service,reads=0,starts=0;
  const domain='jarvis.example.ts.net',host=domain+':8443';
  const b=brain.create({owner:'me',channel:'hq',domain,port:0,
    read:async()=>({projects:[],count:++reads}),
    start:async opts=>{starts++;return service=await require('../local-console').start(opts);}});
  const send=(text,user='me',channel='hq')=>b.command(text,user,channel);
  const [link]=await Promise.all([send('Open my brain'),send('Show my web dashboard')]);
  t.after(()=>service.close());
  assert.equal(starts,1);
  assert.ok(link.includes(service.origin+'/)'));
  function request(path,key='',extra={}){
    const headers={Host:host,Origin:service.origin,'Tailscale-User-Login':'test@example.test',
      'X-Brain-Pair':'1',Authorization:'Bearer '+key,...extra};
    return new Promise((resolve,reject)=>{
      http.request({hostname:'127.0.0.1',port:service.port,path,headers,method:['/','/snapshot'].includes(path)?'GET':'POST'},res=>{
        let body='';
        res.on('data',chunk=>body+=chunk);
        res.on('end',()=>resolve({status:res.statusCode,body}));
      }).on('error',reject).end();
    });
  }
  for(const bad of [{Host:'bad'},{Origin:'https://bad.example'},{'Tailscale-User-Login':''},{'X-Brain-Pair':''},{'Sec-Fetch-Site':'cross-site'}])
    assert.equal((await request('/pair','',bad)).status,403);
  assert.equal((await request('/snapshot')).status,401);
  const {code,key}=JSON.parse((await request('/pair')).body);
  assert.ok(!link.includes(key));
  const approve='pair brain '+code;
  assert.equal(await send(approve,'other'),null);
  assert.equal(await send(approve,'me','other'),null);
  assert.equal((await request('/snapshot',key)).status,403);
  assert.equal(reads,0);
  assert.match(await send(approve),/^Paired/);
  assert.match(await send(approve),/^No matching/);
  assert.equal((await request('/snapshot',key,{'Tailscale-User-Login':'other'})).status,401);
  assert.equal((await request('/approve',key)).status,404);
  assert.equal(JSON.parse((await request('/snapshot',key)).body).count,1);
  assert.equal((await request('/lock',key)).status,204);
  assert.equal((await request('/snapshot',key)).status,401);
  assert.match(await send('close brain'),/closed/);
  assert.match(await send(approve),/^No matching/);
});
