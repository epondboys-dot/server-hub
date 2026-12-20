'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const mission=require('../mission');
test('Jarvis knows its mission: the short version reaches chat, the brain view and Hub planning',()=>{
  const brief=mission.brief();
  assert.ok(brief.length>200 && brief.length<=900,brief.length);
  assert.match(brief,/Director/);assert.match(brief,/Teacher/);
  assert.match(brief,/autonomy/);assert.match(brief,/paper only/);assert.match(brief,/owner decides merges/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','discord-bot.js'),'utf8'),/'Your mission, from the owner[^']*'\+require\('\.\/mission'\)\.brief\(\)/);
  assert.ok(require('../brain-chat').SYSTEM.includes(brief));
  const src=fs.readFileSync(path.join(__dirname,'..','tasks.js'),'utf8');
  assert.match(src,/proj\.repo===PROJECTS\.hub && require\('\.\/mission'\)\.brief\(\)/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','install.sh'),'utf8'),/MISSION\.md/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','..','AGENTS.md'),'utf8'),/MISSION\.md/);
});
test('mission reply fits Discord and keeps the asks short; a missing file says where it lives',()=>{
  const r=mission.reply();
  assert.ok(r.length<=1900);
  assert.match(r,/What you asked for\*\*\n- Autonomy, step by step\.\n/);
  assert.match(r,/Known gaps\*\*\n1\. Paid-agent limits/);
  assert.match(mission.reply(''),/MISSION\.md/);
  assert.equal(mission.brief(''),'');
  assert.equal(mission.section('## A\nx\n## B\ny','B'),'y');
});
