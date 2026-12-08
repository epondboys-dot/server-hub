'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

// Claude PreToolUse receives JSON on stdin. Accept only literal, single wrapper invocations.
function permitted(event,root,mode,bin) {
  const input=event.tool_input || {};
  if (event.cwd!==root) return false;
  if (event.tool_name==='Bash') {
    const command=input.command;
    if (typeof command!=='string' || !command.startsWith(bin+' ') || /[;&|<>\x60$\\\n\r(){}!]/.test(command)) return false;
    const verb=command.slice(bin.length+1).split(/\s/)[0];
    return ['ls','read','grep'].includes(verb) || (mode==='build' && ['edit','write','run'].includes(verb));
  }
  if (!['Read','Edit','Write','Glob','Grep'].includes(event.tool_name)) return false;
  if (['Edit','Write'].includes(event.tool_name) && mode!=='build') return false;
  if (event.tool_name==='Glob' && /(?:\.\.|^\/|~)/.test(input.pattern||'')) return false;
  const target=path.resolve(root,input.file_path||input.path||'.');
  if (target===root) return ['Glob','Grep'].includes(event.tool_name);
  if (path.dirname(target)!==root || !/^[\w-]+(?:\.[\w-]+)+$/.test(path.basename(target))) return false;
  try {
    const stat=fs.lstatSync(target);
    return stat.isFile() && stat.nlink===1;
  } catch (err) {return err.code==='ENOENT' && event.tool_name==='Write';}
}
if(require.main===module) {
  try {
    const [id,mode]=process.argv.slice(2);
    const root=path.join(os.homedir(),'hub','bridges-test',id);
    if (!/^T\d+$/.test(id) || !permitted(JSON.parse(fs.readFileSync(0,'utf8')),root,mode,path.join(__dirname,'b44'))) process.exit(2);
  } catch {process.exit(2);}
}
module.exports={permitted};
