'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {inspect}=require('../project-setup');
const pilot=require('../autopilot');
const owner={user:'1',channel:'hq',owner:true};

test('Crease separate setup preserves unfinished work and only publishes after checks',t=>{
  const source=path.join(__dirname,'../../jarvis-crease/setup-isolated.sh');
  const bash=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'/bin/bash';
  if(!fs.existsSync(source)||!fs.existsSync(bash))return t.skip('needs full checkout and Bash');
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'crease-sandbox-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const script=fs.readFileSync(source,'utf8').replace(/\r/g,'')
    .replace(/^\[\[ .*id -un.*$/m,'export HOME="$PWD"')
    .replace(/^export PATH=.*$/m,`ffmpeg(){ :; }
git(){
  case "$1" in
    remote) echo https://github.com/epondboys-dot/the-crease.git ;;
    clone) [[ "$4" == master ]]; mkdir -p "$6/src/the_crease" "$6/tests"; touch "$6/pyproject.toml" ;;
    branch) if [[ "$PWD" == "$HOME/projects/the-crease" ]]; then echo work; else echo master; fi ;;
    rev-parse) echo same ;;
    status|fetch) : ;;
    *) exit 3 ;;
  esac
}`)
    .replace(/^\/opt\/homebrew\/opt\/python.*$/m,`mkdir -p .venv/bin
cat > .venv/bin/python <<'PY'
#!/bin/bash
echo "$2" >> "$HOME/runs"
[[ "$2" != mypy || ! -e "$HOME/fail" ]]
PY
chmod +x .venv/bin/python`);
  assert.ok(script.includes('export HOME="$PWD"')&&script.includes('git(){')&&script.includes('cat > .venv/bin/python'));
  const at=p=>path.join(cwd,p);
  fs.writeFileSync(at('setup.sh'),script);
  fs.mkdirSync(at('projects/the-crease'),{recursive:true});
  fs.writeFileSync(at('projects/the-crease/draft'),'keep');
  fs.mkdirSync(at('bin'));
  const helper=at('bin/crease-isolated-check');
  fs.writeFileSync(helper,'previous');
  const run=(...args)=>require('node:child_process').spawnSync(bash,['setup.sh',...args],{cwd,encoding:'utf8',timeout:20000});
  assert.match(run().stderr,/checkout needs review/);
  fs.writeFileSync(at('fail'),'');
  assert.equal(run('--separate').status,1);
  assert.equal(fs.readFileSync(helper,'utf8'),'previous');
  fs.unlinkSync(at('fail'));
  const ok=run('--separate');
  assert.equal(ok.status,0,ok.stderr);
  assert.match(fs.readFileSync(helper,'utf8'),/jarvis-crease\/master\.[a-zA-Z0-9]{8}\/\.venv\/bin\/python/);
  assert.deepEqual(fs.readFileSync(at('runs'),'utf8').trim().split(/\s+/),['pip','ruff','mypy','pip','ruff','mypy','pytest']);
  assert.deepEqual(fs.readdirSync(at('projects/the-crease')),['draft']);
  assert.equal(fs.readFileSync(at('projects/the-crease/draft'),'utf8'),'keep');
});

test('Crease probes the environment pinned by a separate helper without executing it',()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'crease-setup-'));
  const dir=path.join(home,'projects','the-crease'),helper=path.join(home,'bin','crease-isolated-check');
  fs.mkdirSync(path.join(dir,'tests'),{recursive:true});
  fs.mkdirSync(path.dirname(helper));
  const env=path.join(home,'.local','share','jarvis-crease','master.abc123XY','.venv','bin');
  fs.mkdirSync(env,{recursive:true});
  const write=id=>fs.writeFileSync(helper,'#!/bin/bash\npy=/Users/jarvis/.local/share/jarvis-crease/'+id+'/.venv/bin/python\nexit 1\n',{mode:0o700});
  const probe=()=>inspect('crease',{home,dir}).map(g=>g.label);
  write('master.abc123XY');
  assert.deepEqual(probe(),['Crease Python']);
  fs.writeFileSync(path.join(env,'python'),'fixture',{mode:0o700});
  assert.deepEqual(probe(),[]);
  write('../jarvis-crease/master.abc123XY');
  assert.deepEqual(probe(),['Crease Python']);
  fs.mkdirSync(path.join(dir,'.venv','bin'),{recursive:true});
  fs.writeFileSync(path.join(dir,'.venv','bin','python'),'fixture',{mode:0o700});
  write('master.00000000');
  assert.deepEqual(probe(),['Crease Python']);
  fs.writeFileSync(helper,'#!/bin/bash\nset -euo pipefail\n');
  assert.deepEqual(probe(),[]);
});

test('setup reports only fixed labels for inaccessible or missing local prerequisites',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'private-project-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const dir=path.join(home,'repo');
  const opts={dir,home,python:process.execPath};
  assert.deepEqual(inspect('x3',opts),[{label:'project checkout',missing:true}]);
  fs.mkdirSync(dir);
  assert.deepEqual(inspect('x3',{...opts,beforeBuild:true}),[]);
  assert.deepEqual(inspect('x3',opts),[{label:'X3 tests',missing:true}]);
  assert.deepEqual(inspect('retro',opts).map(r=>r.label),['Retro test helper','Vite','Playwright']);
  fs.mkdirSync(path.join(dir,'tests'));
  assert.deepEqual(inspect('x3',opts),[]);
  fs.writeFileSync(path.join(dir,'jarvis-bot'),'private');
  assert.deepEqual(inspect('hub',opts),[{label:'Hub test directory',missing:false}]);
  assert.deepEqual(inspect('trading',opts),[]);
});

test('setup warnings surface before approval and on the queue, with morning alerts only for live editing goals',()=>{
  const state={tasks:{}},projects={x3:'gym',trading:'desk'};
  let missing=true;
  const p=pilot.create({state,projects,save:()=>{},setup:name=>{
    assert.equal(name,'x3');
    return missing?[{label:'X3 Python',missing:true}]:[];
  }});
  const say=text=>p.command(text,owner);
  assert.equal(p.command('project health',{...owner,owner:false}),null);
  assert.match(say('project health'),/X3 Python missing/);
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  assert.match(say('start autopilot for x3'),/X3 Python missing/);
  say('confirm autopilot');
  const snapshot=structuredClone(state);
  for(const q of ['How is X3 doing?','autopilot queue','project health'])assert.match(say(q),/X3 Python missing/);
  assert.match(p.projectReport('hq',{alerts:true}),/X3 Python missing/);
  assert.equal(p.projectReport('other',{alerts:true}),'');
  assert.deepEqual(state,snapshot);
  missing=false;
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  missing=true;
  say('pause autopilot');
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  assert.doesNotMatch(say('start autopilot for x3: plan only'),/X3 Python/);
});

test('active goal progress includes only its own prevention tips',()=>{
  const state={tasks:{}},projects={x3:'gym'};
  const p=pilot.create({state,projects,save:()=>{}});
  p.command('start autopilot for x3',owner);
  p.command('confirm autopilot',owner);
  for(let n=1;n<=4;n++){
    const id='T'+n;
    state.tasks[id]={n,id,repo:'gym',channel:'hq',profile:'owner',kind:'plan',status:'done',
      finished:new Date().toISOString(),autopilot:n<=2?state.autopilot.jobs.x3.key:'old',
      approvedBy:'Autopilot',workflow:{checks:['x3']},checkResults:[
        {key:'x3',status:'passed',retry:n<=2?'database busy':'port in use'}]};
  }
  const response=p.command('How is X3 doing?',owner);
  assert.match(response,/Prevention .*database busy/);
  assert.doesNotMatch(response,/port in use/);
});
