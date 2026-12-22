'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const scene=new Function(slice('const regions=[','const lite=')+`
  const regionSet=regions.map((r,i)=>({...r,i})),data={projects:[{},...regions.filter(r=>r.side).map(r=>({key:r.key,name:r.key,priority:8}))]};
  const add=()=>0,fileCount=()=>0,personalPages=()=>[],focusIndex=()=>-1,focus={kind:'all'};
  let thinking=0,voiceLevel=0;
  const regionColor=new Float32Array(NREG*3),activity=new Float32Array(NREG),burst=new Float32Array(NREG);
`+slice('function setRegion','function noteChanges')+slice('function labelList','let labelEls')+
  ';return {data,projectColor,labelList,liveState,regionColor,colors,activity,hex}')();
test('all brain projects have different stable colors, including both Bridges environments',()=>{
  const labels=scene.labelList();
  assert.equal(new Set(labels.map(l=>l.tint)).size,labels.length);
  assert.equal(labels.find(l=>l.text==='x3').tint,'#ff3547');
  assert.equal(labels.find(l=>l.text==='bridges').tint,'#ac54ff');
  assert.match(scene.projectColor('__proto__'),/^#[0-9a-f]{6}$/);
});
test('a failure changes the status and pulse without recoloring a project',()=>{
  const {data,liveState,labelList,colors,regionColor,activity,hex}=scene;
  liveState(0);
  const before=labelList()[0],idle=activity[0];
  data.projects[1].faults=[['T1','Failed']];
  liveState(0);
  const after=labelList()[0];
  assert.equal(after.small,'Failed');
  assert.equal(after.stateColor,colors.Failed);
  assert.equal(after.tint,before.tint);
  assert.deepEqual(regionColor.slice(0,3),new Float32Array(hex(before.tint)));
  assert.ok(activity[0]>idle);
});
