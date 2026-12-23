'use strict';
const fs=require('node:fs');
const path=require('node:path');

function creasePython(home){
  const legacy=path.join(home,'projects','the-crease','.venv/bin/python');
  const helper=path.join(home,'bin','crease-isolated-check');
  try{
    const stat=fs.lstatSync(helper);
    if(!stat.isFile()||stat.size>4096)return legacy;
    const line=fs.readFileSync(helper,'utf8').split('\n')[1];
    const match=/^py=\/Users\/jarvis\/\.local\/share\/jarvis-crease\/(master\.[A-Za-z0-9]{8})\/\.venv\/bin\/python$/.exec(line);
    if(match)return path.join(home,'.local','share','jarvis-crease',match[1],'.venv/bin/python');
  }catch{/* Missing helpers are reported separately. */}
  return legacy;
}

// Filesystem probes only. No repository code, Git operations or package managers.
function inspect(name,{dir,home,python,node=process.execPath,beforeBuild=false}){
  const required={
    crease:()=>[[path.join(home,'bin','crease-isolated-check'),'Crease test helper','run'],
      [creasePython(home),'Crease Python','run'],
      ...beforeBuild?[]:[[path.join(dir,'tests'),'Crease tests','directory']]],
    x3:()=>[[python,'X3 Python','run'],...beforeBuild?[]:[[path.join(dir,'tests'),'X3 tests','directory']]],
    hub:()=>[[node,'Node runtime','run'],[path.join(dir,'jarvis-bot'),'Hub test directory','directory']],
    retro:()=>[[path.join(home,'bin','retro-test'),'Retro test helper','run'],
      [path.join(dir,'node_modules/vite/bin/vite.js'),'Vite'],
      [path.join(dir,'node_modules/@playwright/test/cli.js'),'Playwright']]
  };
  if(!Object.hasOwn(required,name))return [];
  const gaps=[];
  for(const [file,label,type] of [[dir,'project checkout','directory'],...required[name]()]){
    try{
      const stat=fs.statSync(file);
      if(type==='directory'?!stat.isDirectory():!stat.isFile())throw Error('Unexpected file type');
      fs.accessSync(file,type==='run'?fs.constants.X_OK:type==='directory'?
        fs.constants.R_OK|fs.constants.X_OK:fs.constants.R_OK);
    }catch(error){
      gaps.push({label,missing:error.code==='ENOENT'});
      if(file===dir)break;
    }
  }
  return gaps;
}
module.exports={inspect};
