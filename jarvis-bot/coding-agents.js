'use strict';
// Owner-defined local coding agents. Scope is a literal project-relative path,
// never a filesystem argument or an instruction. Approved agents practice only.
const {PROJECTS,NAME_OF}=require('./project-catalog');
const {mayLearn}=require('./training');
const usage='Try "create coding agent lobby for retro in src/lobby/". Use a project folder or source file.';
const starts=text=>/^\s*(?:create|make)(?: (?:me )?a)? coding agent\b/i.test(text);
function parse(text){
  const m=/^\s*(?:create|make)(?: (?:me )?a)? coding agent ([a-z][a-z0-9-]{1,22}) for ([a-z0-9-]+) in ((?:[\w-]+\/)*(?:[\w-]+\/|[\w-]+\.(?:test|spec)\.js|[\w-]+\.(?:js|jsx|ts|tsx|py|cpp|h)))\s*$/i.exec(text);
  if(!m)return null;
  const repo=PROJECTS[m[2].toLowerCase()],project=NAME_OF[repo],scope=m[3];
  if(!project||(/\.(test|spec)\.js$/i.test(scope)&&!testScope(scope))||scope.length>120||!mayLearn({repo,text:m[1]+' '+scope})||/secret|password|credential|token|private|auth/i.test(scope))return null;
  return {id:project+'-code-'+m[1].toLowerCase(),project,scope};
}
function testScope(scope){
  return typeof scope==='string' && /(?:^|\/)tests?\/(?:[\w-]+\/)*[\w-]+\.(?:test|spec)\.js$/.test(scope);
}
function inside(scope,file){
  if(testScope(scope))return typeof file==='string'&&/^(?:[\w-]+\/)*[\w-]+\.(?:test|spec)\.js$/.test(file)&&
    !/(?:^|\/)(?:fixtures?|vendor|dist|build|generated|node_modules|private|secrets?)(?:\/|$)|auth|credential|password|token|secret/i.test(file)&&
    file===scope;
  return typeof file==='string'&&/^(?:[\w-]+\/)*[\w-]+\.(?:js|jsx|ts|tsx|py|cpp|h)$/.test(file)&&
    (scope.endsWith('/')?file.startsWith(scope):file===scope);
}
function fits(a,l){
  if(!a.scope)return true;
  const files=l.reference?.files;
  return l.job==='build'&&l.project===a.project&&!!l.practice&&Array.isArray(files)&&files.length>0&&
    files.some(f=>inside(a.scope,f))&&!require('./model-bakeoff').heldOut({meta:{task:l.id}});
}
const specificity=a=>a.scope?(a.scope.endsWith('/')?a.scope.split('/').length:1000):0;
function route(agents,l){
  return agents.filter(a=>a.status==='shadow'&&a.project===l.project&&a.job==='build'&&fits(a,l)&&!a.graded?.[l.id]?.unavailable)
    .sort((a,b)=>specificity(b)-specificity(a))[0]?.id;
}
module.exports={usage,starts,parse,testScope,inside,fits,route,specificity};
