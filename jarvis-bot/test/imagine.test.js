require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {generate}=require('../imagine');
test('image generation checks prompt policy, runs offline, returns only its PNG',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'imagine-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const root=path.join(home,'hub/mlx/images');
  fs.mkdirSync(path.join(root,'venv/bin'),{recursive:true});
  for(const f of ['ready','venv/bin/mflux-generate'])fs.writeFileSync(path.join(root,f),'');
  let allowed=false,runs=0;
  const request=async url=>({ok:true,json:async()=>url.endsWith('show')?{details:{family:'qwen'}}:
    url.endsWith('chat')?{message:{content:JSON.stringify({allowed})}}:{models:[]}});
  const execute=async(bin,args,opts)=>{
    runs++;
    assert.equal(opts.env.HF_HUB_OFFLINE,'1');
    assert.equal(opts.timeout,300000);
    fs.writeFileSync(args.at(-1),Buffer.from('89504e470d0a1a0a','hex'));
  };
  const run=()=>generate('Ceramic cup','I101',{}, {home,request,execute});
  assert.match((await run()).text,/original/);assert.equal(runs,0);
  allowed=true;assert.equal((await run()).files[0].name,'image.png');
  assert.equal(runs,1);
});
