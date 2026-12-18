'use strict';
const {verified}=require('./repair-evidence');
const {mask}=require('./training');
const {PROJECTS}=require('./project-catalog');

function eligible(j,t) {
  return !!(j?.drafts===true && ['hub','x3','retro'].includes(j.name) && !j.paused &&
    t && t.id===j.task && /^T\d+$/.test(t.id) && t.autopilot===j.key && j.key &&
    t.repo===PROJECTS[j.name] && t.repo===j.repo && t.channel===j.channel && t.request===j.goal &&
    t.kind==='plan' && t.profile==='owner' && t.training==='off' && t.approvedBy==='Autopilot' &&
    t.goalReview && t.reviewRequired && verified(t) && !t.merged && !t.pushed && !t.queued &&
    // Dec 16: a draft needs a clear independent review of exactly this commit. Fallback pre-reviews never count.
    t.review?.result==='clear' && t.review.head===t.checkedHead && (t.review.stage||'independent')==='independent' &&
    !t.dismissed && !t.cancelRequested && t.files?.length && t.plannedOn===t.base &&
    [t.checkedHead,t.base,t.checkedTree].every(v=>/^[a-f0-9]{40}$/.test(v)));
}

// Publish only a single bot-created commit. A final clean tree cannot prove
// that intermediate commits in a repair sequence were safe to publish.
function preflight(t,git) {
  const head=t.checkedHead;
  if(git(['branch','--show-current'])!=='jarvis/'+t.id || git(['status','--porcelain']) ||
    git(['rev-parse','HEAD'])!==head || git(['rev-parse','HEAD^{tree}'])!==t.checkedTree ||
    git(['show','-s','--format=%P',head])!==t.base ||
    git(['show','-s','--format=%B',head])!=='Jarvis '+t.id+' reviewed change')return false;
  const paths=git(['diff','--no-renames','--name-only',t.base,head]).split('\n');
  if(!paths.length || paths.length>60 || paths.some(p=>!/^[-\w./ ]+\.(?:js|ts|jsx|tsx|py|css|html|md)$/i.test(p) ||
    /(^|\/)(\.|node_modules|secrets?|credentials?|private|auth|tokens?|keys?)(?:[./_-]|$)/i.test(p)))return false;
  const patch=git(['diff','--no-ext-diff','--no-textconv','--no-renames',t.base,head]);
  return !!patch && patch.length<=60000 && mask(patch)===patch &&
    !/Binary files |(?:mode | )1[26]0000|PRIVATE KEY|\[masked\]|https?:\/\/[^\s/]+@/i.test(patch);
}

async function publish({job,task,owner,allowed,git,push,request,save}) {
  const t=task;
  if(!eligible(job,t)||!allowed()||!/^[a-z0-9-]{1,39}$/i.test(owner))return 'Draft withheld. Review the task manually.';
  const slug=owner+'/'+t.repo,branch='jarvis/'+t.id,sha=t.checkedHead;
  try {
    const base=await request('GET',slug+'/git/ref/heads/main');
    if(base.object?.sha!==t.base||!allowed()||!eligible(job,t)||t.checkedHead!==sha||!preflight(t,git))
      return 'Draft withheld. Check branch history, scope and the current base.';
    await push(slug,branch,sha);
    t.pushedHead=sha;
    t.pushed=new Date().toISOString();
    save();
    if(!allowed())return 'Branch pushed. Draft creation stopped.';
    const ref=await request('GET',slug+'/git/ref/heads/'+branch);
    if(!allowed()||ref.object?.sha!==sha||t.cancelRequested||t.dismissed||t.merged||!verified(t)||t.checkedHead!==sha)
      return 'Branch pushed. Review the remote revision before opening a PR.';
    const pr=await request('POST',slug+'/pulls',{draft:true,head:branch,base:'main',
      title:'Jarvis '+t.id+' reviewed change',body:'Local checks and independent review completed for '+sha+'. Owner review required before merge.'});
    if(pr.draft!==true||pr.head?.sha!==sha||pr.base?.ref!=='main'||!Number.isSafeInteger(pr.number))throw Error();
    t.pr=pr.number;
    save();
    return 'Draft ready for owner review · <https://github.com/'+slug+'/pull/'+t.pr+'>';
  }catch{return 'Draft publication unconfirmed. Inspect GitHub before retrying. No automatic retry.';}
}
module.exports={eligible,preflight,publish};
