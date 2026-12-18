'use strict';
require('./isolate-home');
// docs/COMMANDS.md must match the bot's help text, so Jarvis's knowledge base knows its own commands.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {build}=require('../commands-doc');
test('docs/COMMANDS.md is up to date with the help text (regenerate: node jarvis-bot/commands-doc.js)',()=>{
  const doc=fs.readFileSync(path.join(__dirname,'..','..','docs','COMMANDS.md'),'utf8');
  assert.equal(doc.replace(/\r\n/g,'\n'),build().replace(/\r\n/g,'\n'),'Help text changed: run node jarvis-bot/commands-doc.js and commit docs/COMMANDS.md');
  for(const needle of ['`reload`','`librarian delete`','02:30','`exam <model>`','`heat`','`mission`','`discard <id>`'])assert.ok(doc.includes(needle),needle);
});
