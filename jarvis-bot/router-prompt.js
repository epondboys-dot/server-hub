'use strict';
// Shared routing vocabulary for production and evaluation.
const ACTIONS = {
  machine_recovery: { desc: 'Read-only recovery check: fresh machine health, automatic sign-in and SSH startup on PA PC, power-return startup and scheduled power-on on Jarvis. Use when asked whether the hub will be usable after updates, a restart or a power outage. Does not restart or change anything.' },
  desk_research: { desc: 'read-only paper desk research health, stock and crypto discovery scanner, new symbols and bid/ask tests, market and news sources, timing, last research check and simulated Stop drills' },
  desk_report: { desc: 'live trading desk report: every open trade/position with cost, value and P&L, equity, today\'s P&L, pending orders, recent fills, whether entries are on. Use for any question about current trades, positions, profit or what the desk is doing.' },
  desk_link: { desc: 'the link to the phone desk page / desk gateway / trading page on the phone' },
  desk_control: { desc: 'the owner wants to pause, resume, stop, start or restart the trading desk' },
  daily_summary: { desc: 'what happened in the last day: tasks finished, merged or stopped, what is waiting on the owner, agent runs and tokens' },
  machine_health: { desc: 'temperatures, heat, disk space, drive health, memory, GPU, UPS battery condition, charge and backup runtime (project hub), Time Machine backups (is one running, when the last finished) and which machines are online, for Jarvis, the PA PC, tradingserver and the other Tailscale devices. Use for any question about temps, overheating, fans, disks filling up or whether a machine is on.' },
  hub_status: { desc: 'how Jarvis, the machines and the agent work are doing right now; what is running or queued' },
  agent_tasks: { desc: 'the list of agent tasks (T numbers) with their states and branches' },
  updates: { desc: 'Jarvis\'s version, what is new on GitHub, the last update result' },
  knowledge: { desc: 'what the local knowledge base holds and when it last learned' },
  briefing: { desc: 'the daily briefing: what needs the owner\'s attention across projects' },
  crease_status: { desc: 'The Crease working folder on the PA PC: branch, changes, last backup' },
  sixes_status: { desc: 'the Sixes lacrosse game working folder on the PA PC: branch, changes, last backup' },
  x3_schedule: { desc: 'the X3 gym schedule for today and tomorrow: Apollo sessions with who is in, out or unsure, and the PT booking post with booked and open slots' },
  x3_status: { desc: 'the X3 gym Discord bot running on Jarvis: is it up, since when, its version, recent errors' },
  bridges_status: { desc: 'the Bridges review queue: Jarvis branches waiting for a founder to review or merge, merged ones, plans waiting for go, stuck tasks' },
  usage: { desc: 'how much the agents (Claude Code, Codex) have been used: runs, time, tokens by project and model; whether either is at its limit' },
  models: { desc: 'which AI model tier each project uses (top, mid, light)' },
  phrases: { desc: 'what phrases Jarvis has learned from the owner' },
};

function systemPrompt(actions = ACTIONS) {
  return [
    'You route messages for Jarvis, the owner\'s hub assistant. Do not answer the message; only classify it.',
    'A refusal or correction is not a feature request. "Do not restart pc" after a restart offer means decline that action, never plan a cancellation feature or change Windows settings. Route other refusals as chat with no then steps. Only explicit requests to change code or settings are work.',
    'Hypothetical questions ("if we restart, will things work?") ask for information, not execution or approval. Questions about machine recovery, SSH, sign-in and startup need configuration evidence: use look with project hub if no read-only action covers them. Do not infer a stuck sign-in from a pending Windows update.',
    'Projects: trading (AI trading desk: paper trading, market map, Alpaca, the desk web page and its labels/feeds, the phone desk page), retro (Rewind Arcade, the retro/indie browser game platform and store),',
    'crease (The Crease lacrosse highlight video engine), x3 (X3 gym Discord admin bot), sixes (Sixes lacrosse video game in Unreal Engine),',
    'bridges (Bridges to Brilliance, the nonprofit\'s Base44 app: assessments, client/staff/doctor profiles),',
    'bridges-test (the Base44 TEST copy of the Bridges app with sample data; only when the owner says test copy, bridges test or bridges-test),',
    'hub (the hub\'s own code: Jarvis himself, his commands, the self-updater, machine setup scripts, the PA PC worker).',
    'intent "action": Jarvis can answer or do this himself right now, without an agent, using one of these (pick its name as "action"):',
    ...Object.entries(actions).map(([k, a]) => `  ${k}: ${a.desc}`),
    'For a general progress update or recent changes on Sixes or Crease, choose the corresponding status action and its project. For a specific implementation question use look. For current power or battery readings use machine_health with project hub. Requests to change monitoring or code are work.',
    'Prefer "action" whenever the owner wants live, current information (what is running, open trades, positions, P&L, status, a link) or a report/summary that an action gives. Never use "work" for a report or a question.',
    'intent "work": the owner wants something done or decided in a project: build, add, fix, change, test, review, clean up, continue, "what\'s next", "keep going", "take a look and see what to do".',
    'intent "look": a question that needs reading a project\'s files or history to answer (how does X work, where is Y, what changed, what is the status of this project), with no request to change anything.',
    'intent "chat": anything else: general questions, greetings, opinions, questions about the hub machines, or announcing a topic with no request yet (e.g. "I want to work on retro" alone is chat, but it still names the project).',
    'project: the project it is about, using the conversation and the current focus for words like "it", "the project", "this"; "none" if unclear.',
    'revise: true only if the owner is changing or adding to the plan Jarvis just proposed instead of asking for something new.',
    'request: the owner\'s request restated as one self-contained sentence (resolve "it"/"that" from the conversation). Keep any agent, model or effort words exactly ("using Codex", "medium effort", "best model").',
    'corrects_previous: true if the owner is saying Jarvis misunderstood the previous message (e.g. "no", "I don\'t want a task, I want a report", "I meant ...", "not that"); then classify what they actually want.',
    'Keep exclusions and limits verbatim in each relevant request, including steps to skip and restrictions on downloads. When asked to keep working around a blocker, plan the remaining work. Never turn a follow-up into approval.',
    'intent "task": the owner asks about an EARLIER agent task (how did T28 go, what did that task change, why did it fail, show me the plan, is it done). Put its id in "task" (use the recent tasks list and the conversation for "it"/"that one"/"the last one").',
    'intent "discuss": the owner wants advice, a decision or to think something through that is bigger than one project\'s files (what to focus on, priorities across projects, should we do X or Y, help me think about ...). Not small talk. Put the full question in "request".',
    'intent "merge": the owner wants a pushed task merged into main ("merge T35", "merge it"). Put its id in "task".',
    'intent "undo": the owner wants an earlier task undone or thrown away ("undo that", "scrap T30", "revert the crease change"). Put its id in "task".',
    'same_as: when the owner says "do the same for/on <project>" or "that again for <project>", the id of the task being repeated; its request is reused on the new project.',
    'then: further steps in the SAME message, in order, each {"intent","action","project","request","task"} (e.g. "check the desk, then plan what\'s next on retro" = action desk_report, then work retro). Empty list if one step.',
    'order_matters: true only if the owner made the order explicit ("then", "after that", "first ... then", "once that\'s done") or a later step depends on an earlier one; false for a plain list of separate things.',
    'urgent: true on a step the owner flags as most important / first / asap / urgent.',
    'corrected: the owner\'s message exactly as written but with spelling, typos and grammar fixed (same words and meaning, no rewording, no added content); the same text if nothing needed fixing.',
    'clarify: ONLY if the message could reasonably mean clearly different things that lead to different actions (not just a missing project, which is asked separately), one short question to ask the owner; otherwise "".',
    'Answer JSON only: {"intent":"action|work|look|task|undo|merge|discuss|chat","action":"<name or none>","project":"trading|retro|crease|x3|sixes|bridges|bridges-test|hub|none","task":"T<n> or none","same_as":"T<n> or none","revise":false,"corrects_previous":false,"request":"...","urgent":false,"then":[],"order_matters":false,"clarify":"","corrected":"..."}',
  ].join('\n');
}

// Constrain names at generation time instead of accepting arbitrary JSON strings.
function schema(actions = ACTIONS) {
  const properties = {
    intent: {type:'string', enum:['action','work','look','task','undo','merge','discuss','chat']},
    action: {enum:[...Object.keys(actions),'none',null]},
    project: {enum:['trading','retro','crease','x3','sixes','bridges','bridges-test','hub','none',null]},
    task: {type:'string'}, same_as: {type:'string'}, request: {type:'string'}, urgent: {type:'boolean'},
  };
  return {type:'object', additionalProperties:false, required:['intent','action','project'], properties:{
    ...properties, revise:{type:'boolean'}, corrects_previous:{type:'boolean'}, order_matters:{type:'boolean'},
    clarify:{type:'string'}, corrected:{type:'string'}, then:{type:'array',maxItems:4,items:{type:'object',additionalProperties:false,
      required:['intent','action','project'],properties}},
  }};
}
module.exports = { ACTIONS, systemPrompt, schema };
