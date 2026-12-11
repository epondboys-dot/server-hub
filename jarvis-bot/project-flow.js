'use strict';
const {mask} = require('./training');

// Check names are data in the approved plan. Only Jarvis maps them to executables.
const labels = {
  unit:'unit tests', build:'production build', browser:'WebKit', firefox:'Firefox',
  hub:'Jarvis tests', x3:'X3 unit tests', sixes:'PA PC editor build', crease:'PA PC tests',
  patch:'patch check'
};
const profiles = {
  'server-hub':['hub'], 'x3-discord-admin-ai':['x3'], 'retro-game-platform':['unit','build','browser'],
  'lax-sixes':['sixes'], 'the-crease':['crease'], 'ai-daytrading-bot':['patch'], 'bridges-app':['patch']
};

function propose(task) {
  if (task.profile!=='owner' || task.kind!=='plan' || !Object.hasOwn(profiles,task.repo)) return null;
  const request = String(task.originalMessage || task.request || '').replace(/’/g,"'");
  const text = [request,task.request,task.plan].filter(Boolean).join('\n').replace(/’/g,"'");
  const negative = /\b(?:no|skip|exclude|avoid|without|don't|do not|never|defer|leave out|move past|beyond|past|not)\b/i;
  const limits = text.split(/[.!?;\n]|\bbut\b/i).filter(line=>negative.test(line))
    .map(line=>line.slice(line.search(negative)));
  const excludes = target => limits.some(line=>target.test(line));
  if (limits.some(line=>/\b(?:tests?|checks?|verification|builds?|testing|building)\b/i.test(line) &&
        !/\b(?:firefox|webkit|browsers?)\b/i.test(line))) return null;
  if (/\b(?:only|just)\b.{0,24}\b(?:test|build|check|docs?|documentation)\b/i.test(request)) return null;
  const checks = [...profiles[task.repo]];
  let installFirefox = false;
  if (task.repo==='retro-game-platform') {
    if (excludes(/\b(?:browsers?|webkit)\b/i)) checks.splice(checks.indexOf('browser'),1);
    if (/\bfirefox\b/i.test(request) && !excludes(/\b(?:firefox|browsers?)\b/i) &&
        !/\bfirefox\b.{0,24}\b(?:out of scope|excluded|skipped|deferred)\b/i.test(text)) {
      checks.push('firefox');
      installFirefox = !task.multiProject && !excludes(/\b(?:install\w*|download\w*|network|packages?|dependencies|fetch\w*)\b/i) &&
        !/\b(?:offline|already installed only|owner (?:must |will )?install\w*|(?:install\w*|download\w*) (?:are |is )?(?:forbidden|not allowed|disabled))\b/i.test(text);
    }
  }
  return {checks,installFirefox};
}

function preview(flow) {
  if (!flow) return '';
  return 'Included in your approval: '+flow.checks.map(key=>labels[key]).join(', ')+
    (flow.installFirefox?' and a Playwright Firefox download if missing':'')+'.';
}

function report(task) {
  if (!task.checkResults?.length) return '';
  return 'Jarvis checks: '+task.checkResults.map(r=>labels[r.key]+' '+r.status+
    (r.reason?' ('+r.reason+')':'')).join(' · ')+'.';
}

function explain(error) {
  const s=String(error.message);
  if (/timed out|time limit/i.test(s)) return 'time limit';
  if (/ENOENT|not found|missing|cannot find module|doesn.t exist/i.test(s)) return 'missing prerequisite';
  if (/permission denied|EACCES/i.test(s)) return 'permission denied';
  if (/unreachable|could not resolve|connection refused/i.test(s)) return 'connection unavailable';
  return 'check did not complete successfully';
}

async function verify(task, execute, save) {
  if (!task.workflow) return;
  const expected=propose(task);
  if (!expected || JSON.stringify(expected)!==JSON.stringify(task.workflow)) throw Error('Check scope changed. Review a new plan.');
  task.checkResults=[];
  for (const key of expected.checks) {
    if (task.cancelRequested) throw Error('Cancelled');
    const result={key,status:'running',started:Date.now()};
    task.checkResults.push(result);
    save();
    try {
      const info=await execute(key,expected.installFirefox);
      result.status='passed';
      if (task.cancelRequested) throw Error('Cancelled');
      const output=typeof info==='string' ? info : info?.output || '';
      const counts=output.match(/(?:^|\s)(\d+) passed\b/i) || output.match(/(?:^|\s)pass\s+(\d+)\b/i);
      const ran=output.match(/Ran (\d+) tests?/i);
      const skipped=output.match(/(?:^|\s)skipped\s+(\d+)/i) || output.match(/(\d+) skipped/i);
      const missingCount=task.autopilot && ['x3','hub','unit','browser','firefox'].includes(key) && !counts && !ran;
      const allSkipped=ran && Number(output.match(/skipped=(\d+)/)?.[1])>=Number(ran[1]);
      if (missingCount || allSkipped || counts?.[1]==='0' || ran?.[1]==='0' || /\b0 tests\b/i.test(output) && !counts) {
        result.status='unverified';
        result.reason='no passing tests reported';
      } else result.reason=[info?.installed?'Firefox installed':'',counts ? counts[1]+' passed' : ran ? ran[1]+' ran' : '',Number(skipped?.[1]) ? skipped[1]+' skipped' : ''].filter(Boolean).join(', ');
    } catch (error) {
      if (task.cancelRequested || error.cancelled) {
        result.status='stopped';
        save();
        throw error;
      }
      result.status='failed';
      result.reason=explain(error);
    }
    result.ms=Date.now()-result.started;
    save();
  }
}

function recent(tasks,channel,repo) {
  return tasks.filter(t=>t.channel===channel && (!repo || t.repo===repo) &&
    !t.dismissed && !['superseded','discarded'].includes(t.status) && (!t.profile || t.profile==='owner'))
    .sort((a,b)=>b.n-a.n);
}

// Use a fixed vocabulary for past blockers. Never inject a previous answer as instructions.
function context(task,tasks) {
  if (task.profile!=='owner') return '';
  const rows=recent(tasks,task.channel,task.repo).filter(t=>t.id!==task.id &&
    ['failed','interrupted','done','cancelled'].includes(t.status)).slice(0,3);
  if (!rows.length) return '';
  const facts=rows.map(t=>{
    const result=String(t.summary || t.error || '');
    const blocked=t.empty || t.status!=='done' || t.checkResults?.some(r=>r.status==='failed');
    const topics=blocked ? ['firefox','webkit','playwright','dependencies','permissions','timeout','build','tests']
      .filter(word=>result.toLowerCase().includes(word)) : [];
    const recovered=t.repair?.finished && t.merged && t.checkResults?.every(r=>r.status==='passed')
      ? t.repair.before.filter(r=>r.status==='failed').map(r=>labels[r.key]).join(', ') : '';
    return [t.id,t.empty?'no changes':t.status,topics.join(', '),report(t),
      recovered && 'Merged after repair and retest of '+recovered,
      t.prepared?.filter(engine=>['webkit','firefox'].includes(engine)).map(engine=>'Provisioned '+engine).join(', ')
    ].filter(Boolean).join(' ');
  });
  return 'Previous outcomes for this project:\n'+facts.join('\n')+
    '\nCheck whether prior blockers still apply. Respect requests to move past them. Choose independent work when possible. Explain the next useful step in everyday language. Handle routine checks yourself.';
}

function recap(task) {
  const text=mask(task.summary || task.error || task.plan || task.request || '').trim().slice(0,600);
  return [task.id+' · '+task.repo+' · '+(task.empty?'no changes':task.status),report(task),text].filter(Boolean).join('\n');
}

// Probe the trusted shared installation. Browser download is scoped to the
// approved engine and is never triggered by a failing test or arbitrary output.
async function prepareBrowser(engine,execute,{source,node,stopped}) {
  if (!['webkit','firefox'].includes(engine)) throw Error('Unknown browser');
  if (stopped()) throw Error('Cancelled');
  const probe="const pw=require('@playwright/test');console.log(require('node:fs').existsSync(pw."+engine+".executablePath())?'present':'missing')";
  const status=await execute(node,source,['-e',probe],1);
  if (stopped()) throw Error('Cancelled');
  if (status==='present') return false;
  if (status!=='missing') throw Error('Browser probe failed');
  await execute(node,source,['node_modules/@playwright/test/cli.js','install',engine],10);
  return true;
}

async function retroCheck(key,installFirefox,execute,dirs) {
  const {helper,wt,stopped}=dirs;
  if (!profiles['retro-game-platform'].includes(key) && key!=='firefox') throw Error('Unknown check');
  const installed=key==='firefox' && installFirefox && await prepareBrowser('firefox',execute,dirs);
  if (stopped()) throw Error('Cancelled');
  const output=await execute(helper,wt,[key==='unit'?'test':key],10);
  return {installed,output};
}

function followUp(text) {
  const q=text.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/’/g,"'");
  if (/^(?:where are we(?: at)?|did (?:the )?(?:tests|checks) pass|how'd (?:it|that) go|how (?:did|is) (?:that|it|the last (?:one|task)) (?:go|going)|what happened(?: with (?:that|it))?|what (?:failed|worked|went wrong)|did (?:it|that) (?:work|pass|finish)|where did we leave off|what's the latest on (?:it|that))$/.test(q)) return 'recap';
  if (/^(?:keep going|keep working|continue|continue working(?: on (?:it|that))?|what(?:'s| is) next|take the next step|move (?:on|forward)|keep (?:it|this) moving)$/.test(q)) return 'continue';
  return null;
}

module.exports={labels,prepareBrowser,retroCheck,followUp,propose,preview,report,verify,recent,context,recap};
