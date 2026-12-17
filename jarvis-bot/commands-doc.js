'use strict';
// Builds docs/COMMANDS.md from the bot's own help text (Dec 17). Jarvis's knowledge base learns from .md docs, and a
// probe found `ask` could not answer questions about Jarvis's own commands (restart with `reload`, `librarian delete`,
// nightly learning at 02:30, heat levels, `exam`), because they only existed inside the code.
// test/commands-doc.test.js fails when the doc is out of date. Regenerate with: node jarvis-bot/commands-doc.js
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function arrayAfter(src,marker){
  const i=src.indexOf(marker);if(i<0)throw Error('missing '+marker);
  const start=src.indexOf('[',i),end=src.indexOf('\n].join',start);
  return vm.runInNewContext(src.slice(start,end+2));
}
// The opening comment of each module, which says in plain words what that part of Jarvis does and why.
function headers(dir){
  return fs.readdirSync(dir).filter(f=>f.endsWith('.js')&&f!=='commands-doc.js').sort().flatMap(f=>{
    const lines=[];
    for(const line of fs.readFileSync(path.join(dir,f),'utf8').split('\n')){
      if(!lines.length&&/^'use strict'/.test(line))continue;
      if(!/^\/\//.test(line))break;
      lines.push(line.replace(/^\/\/ ?/,''));
    }
    while(lines.length&&!lines.at(-1).trim())lines.pop();
    return lines.length>=2?['### '+f,'','```text',...lines,'```','']:[];
  });
}
function build(dir=__dirname){
  const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
  const help=arrayAfter(read('discord-bot.js'),'const HELP = ['),usage=arrayAfter(read('tasks.js'),'const USAGE = [');
  const desk=vm.runInNewContext(/const USAGE = ('(?:[^'\\]|\\.)*');/.exec(read('desk.js'))[1]);
  return ['# Jarvis commands','',
    'Generated from the bot\'s own help text by `jarvis-bot/commands-doc.js`; do not edit by hand. Jarvis\'s knowledge base learns from this file, so `ask` can answer questions about Jarvis\'s own commands.',
    '','## Discord and HQ','',...help,'','## Agent tasks','',...usage,'','## Trading desk (paper only)','',desk,'',
    '## How each part works','','The opening comment of each part of the bot, in its own words.','',...headers(dir)].join('\n');
}
if(require.main===module){fs.writeFileSync(path.join(__dirname,'..','docs','COMMANDS.md'),build());console.log('docs/COMMANDS.md written');}
module.exports={build};
