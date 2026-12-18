'use strict';
const {PROJECTS,NAME_OF}=require('./project-catalog');
const clean=text=>text.toLowerCase().replace(/’/g,"'").replace(/[.!? ]+$/,'').replace(/^(?:please |jarvis[, ]+)+/,'');
function refusal(text){
  return /^(?:no thanks|no thank you|not now|(?:don't|dont|do not|never) (?:push|merge|build|run|start|deploy|update|approve|execute|delete|do that|change|restart|reboot)\b.*)$/s.test(clean(text));
}
function report(text,actions){
  const t=clean(text);
  let action,project='hub';
  const status=/^(?:what's new with|what is new with|what branch is) (?:the )?(sixes|crease)(?: on)?$/.exec(t);
  if(status){project=status[1];action=project+'_status';}
  else if(/^(?:how's|how is) (?:the )?(?:ups )?battery(?: doing)?$/.test(t))action='machine_health';
  else if(/^(?:did (?:the )?pa pc (?:restart|reboot)|is (?:the )?pa pc (?:back|online|back online))$/.test(t))action='machine_recovery';
  if(action && Object.hasOwn(actions,action) && typeof actions[action]?.run==='function')return {intent:'action',action,project,request:text};
}
// Compare a single explicit project against the proposed steps before focus, learning or dispatch.
function check(text,c){
  const t=clean(text).replace(/\bbridges[ -]test(?:[ -]copy)?\b/g,'bridges-test');
  const names=new Set((t.match(/[\w-]+/g)||[]).filter(w=>w!=='jarvis'&&Object.hasOwn(PROJECTS,w)).map(w=>PROJECTS[w]));
  if(names.size!==1)return c;
  const [repo]=names;
  const target=NAME_OF[repo];
  if(!t.split(/[^\w-]+/).includes(target))return c;
  const mismatch=[c,...(c.then||[])].some(s=>['work','look'].includes(s.intent)&&(s.project ? PROJECTS[s.project]!==repo : target==='bridges-test'));
  if(!mismatch)return c;
  if(c.intent==='look'&&!c.contextual&&!c.corrects&&!c.revise&&!c.clarify&&!c.then?.length&&
    /^(?:where|how|which|what|explain|show)\b/.test(t)){
    return {intent:'look',project:target,request:text};
  }
  return null;
}
module.exports={refusal,report,check};
