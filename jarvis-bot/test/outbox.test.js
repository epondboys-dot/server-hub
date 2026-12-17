require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const box=require('../outbox');
test('exports only validated task files in the originating channel',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'outbox-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const tasks=[{id:'T1',status:'done',channel:'a'}];
  assert.deepEqual(box.forTask(tasks,'T1','a',root),[]);
  assert.throws(()=>box.directory('../T1',true,root));
  const dir=box.directory('T1',true,root);
  for(const name of ['chart data.csv','settings.json','app.exe','.env.txt','fake.png'])fs.writeFileSync(path.join(dir,name),'text');
  fs.writeFileSync(path.join(dir,'bad.json'),'{"access_token":"123"}');
  fs.writeFileSync(path.join(dir,'active.svg'),'<svg><script>alert(1)</script></svg>');
  fs.writeFileSync(path.join(root,'outside'),'private');
  fs.linkSync(path.join(root,'outside'),path.join(dir,'link.txt'));
  assert.deepEqual(box.forTask(tasks,'T1','a',root).map(f=>f.name),['chart_data.csv']);
  assert.deepEqual(box.forTask(tasks,'T1','b',root),[]);
  assert.equal(box.acceptable('big.txt',Buffer.alloc(8*1024*1024+1)),false);
  if(process.platform!=='win32'){
    fs.symlinkSync(root,path.join(root,'hub/outbox/T2'));
    assert.deepEqual(box.files('T2',root),[]);
  }
});
