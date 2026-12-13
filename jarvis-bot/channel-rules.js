'use strict';
const fs = require('node:fs');
const profiles = {
  'bridges-founders': { repo: 'bridges-app', name: 'Bridges app', alias: 'bridges' },
  'x3-owner': { repo: 'x3-discord-admin-ai', name: 'X3 bot', alias: 'x3' },
  // Dec 8 (owner): Jarvis for X3 staff in their private channels (#pt-team, #front-desk). Read-only schedule
  // answers + general gym Q&A; nothing medical/personal; no admin; training off. Anyone who can see the channel
  // may ask (the channel's own privacy is the gate) unless the rule lists people.
  'x3-staff': { repo: 'x3-discord-admin-ai', name: 'X3 staff', alias: 'x3' }
};
// 'google' (owner, Dec 8): Bridges Drive/Gmail for founders in their channel. Opt-in per channel in the registry.
const commands = ['chat','look','plan','revise','go','retry','cancel','tasks','status','push','help','google'];
const snowflake = s => typeof s === 'string' && /^\d{17,20}$/.test(s);
function load(file, ownerChannel, log = console.warn) {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || (process.platform !== 'win32' && ((st.mode & 0o777) !== 0o600 || st.uid !== process.getuid()))) throw Error();
    const {channels} = JSON.parse(fs.readFileSync(file,'utf8'));
    if (!channels || Array.isArray(channels) || typeof channels !== 'object') throw Error();
    const map = new Map();
    for (const [id, rule] of Object.entries(channels)) {
      if (!snowflake(id) || !rule) throw Error();
      if (rule.profile === 'owner') {
        if ((ownerChannel && id !== ownerChannel) || [...map.values()].some(r=>r.profile==='owner')) throw Error();
      } else {
        const spec = Object.hasOwn(profiles,rule.profile) && profiles[rule.profile];
        if (!spec || id === ownerChannel || !Array.isArray(rule.people) || !rule.people.every(snowflake) ||
            !Array.isArray(rule.commands) || !rule.commands.every(c=>commands.includes(c)) ||
            ![rule.projects,rule.knowledge].every(list=>Array.isArray(list) && list.length===1 && list[0]===spec.repo) ||
            !['people','owner'].includes(rule.approve) || rule.training !== 'off') throw Error();
      }
      map.set(id,rule);
    }
    return map;
  } catch { log('Channel registry unavailable or invalid. Using legacy owner access.'); return null; }
}

function gate(registry, owners, home, { channel, author, bot, dm, mentioned }) {
  if (bot) return null;
  const owner = owners.includes(author);
  if (dm || channel === home) return owner ? {profile:'owner'} : null;
  if (!registry) return owner && !home && mentioned ? {profile:'owner'} : null;
  const rule = registry.get(channel);
  if (!rule) return null;
  if (rule.profile === 'owner') return owner ? rule : null;
  if (rule.profile === 'x3-staff') return owner || !rule.people.length || rule.people.includes(author) ? rule : null;
  return rule.people.includes(author) && (rule.profile !== 'x3-owner' || owner) ? rule : null;
}

const foreignResource = /(?:^|[\s"'=(])(?:~\/|\/)[^\s]*|\b(?:localhost|127\.0\.0\.1|\d{1,3}(?:\.\d{1,3}){3}|ssh|sudo|hostnames?|filesystem|system settings|hub settings|on the hub|about the hub|hub repo|daytrading|daytradingbot|lax-sixes|arcade|the[- ]crease|rewind|six[e]s|unreal engine)\b/i;
const forbidden = /\b(?:health|kill switch|repair|restart|reboot|shutdown|hub updates?|update jarvis|update the hub|merge|deploy|trading|portfolio|stock prices?|weather|trades?|settings files?|system settings|server settings|configuration files?|desk|sixes|crease|retro|rewind|alpaca|tailscale|server-hub|playbook|bakeoff|training|learn|models|secrets?|tokens?|passwords?|credentials?|machines?|servers?|pa pc|mac mini|tradingserver|home channel|other projects?|owner settings|system prompt|what needs me|jarvis(?:'s)? (?:settings|machines?|projects?|files?)|(?:other|another) repos?|all projects|server hub|daily summary|hub summary|dismiss|voice notes?)\b|(?:^|\s)(?:~\/|\/(?:etc|Users|home|var|opt|Library)\/)|\.\.[\\/]|[a-z]:[\\/]|\.env\b/i;
function inScope(spec, text) {
  return !foreignResource.test(text) && !forbidden.test(text) && !(spec.alias==='bridges' ? /\b(?:x3|gym bot)\b/i : /\b(?:bridges|btb|brillianc[e]|bridgemetric)\b/i).test(text);
}
function parse(rule, text) {
  const spec = profiles[rule.profile];
  if (!text || text.length>3000 || /[\r\n]/.test(text) || !inScope(spec,text)) return null;
  text=text.trim().replace(/^(T\d+)\s*:\s*(.+)$/i,'revise $1 $2');
  if(require('./next-step').question(text))
    return spec.alias && rule.profile!=='x3-staff' && rule.commands.includes('tasks')?{cmd:'tasks',arg:'priorities'}:null;
  const follow=require('./project-flow').followUp(text);
  const progress=/^(?:how(?:'s| is) (?:the project|the app|the bot|bridges|x3) doing|what(?:'s| is) left|show my progress|what needs (?:my|our) attention)[?!.]*$/i.test(text.replace(/’/g,"'"));
  if(spec.alias && rule.profile!=='x3-staff' && (follow || progress) && rule.commands.includes('tasks'))
    return {cmd:'tasks',arg:progress?'progress':follow};
  if(/^(?:go ahead|go ahead with (?:it|that|the plan)|build (?:it|that|the plan)|implement (?:it|that|the plan))[.!]*$/i.test(text)) text='go';
  if(/^(?:try again|retry (?:that|it))[.!]*$/i.test(text)) text='retry';
  const m = /^(\S+)(?:\s+([\s\S]+))?$/.exec(text.trim());
  if (!m) return null;
  let cmd=m[1].toLowerCase(), arg=m[2] || '', id;
  if (cmd==='approve') cmd='go';
  if (['help','status','tasks'].includes(cmd)) { if (arg) return null; }
  else if (['go','push','retry','cancel','revise'].includes(cmd)) {
    if (cmd==='revise') {
      const match=/^(T\d+)\s+(.+)$/i.exec(arg);
      if (!match) return null;
      id=match[1].toUpperCase(); arg=match[2];
    } else {
      if (arg && !/^T\d+$/i.test(arg)) return null;
      id=arg.toUpperCase() || undefined; arg='';
    }
  } else if (['plan','look'].includes(cmd)) {
    const words=arg.split(/\s+/);
    if ([spec.alias,spec.repo].includes(words[0].toLowerCase())) words.shift();
    arg=words.join(' ');
    if (!arg || /^(?:hub|jarvis|arcade|lax|gym|brilliance)\b/i.test(arg)) return null;
  } else {
    if (/^(?:summary|use|think|build|commit|confirm|teach|when i say|forget|clear|abort|stop|local|push|status|details|retry|work on|agents|usage|ask hub|help|restore|backup|checkpoint|train|test|reviewer|research|briefing|attention|discard|switch|phrases|repo|kb|updates?)\b/i.test(text)) return null;
    // Unqualified conversation must have a project subject or be a follow-up.
    const subject = spec.alias==='bridges' ? /\b(?:bridges?|brilliance|btb|bridgemetric|base44|assessments?|scoring|founders?)\b/i :
      /\b(?:x3|gym|discord|staff|roles?|athletes?)\b/i;
    const projectTalk = /\b(?:app|bot|repo(?:sitory)?|project|code|functions?|files?|modules?|features?|screens?|forms?|bugs?|tests?|plans?|branches|tasks?|buttons?|interface|implementation|component|pages?|workflow|logic|commands?|home|colou?rs?|text|words?|titles?|headings?|headers?|fonts?|logos?|menus?|icons?|images?|layout|styles?|labels?|links?|welcome)\b/i;
    const followup = /^(?:hi|hello|thanks|thank you|why|what about (?:it|that|this)|how (?:does|would) (?:it|that|this)|tell me more|explain (?:it|that|this)|what(?:'s| is) next)\b/i;
    if (!subject.test(text) && !projectTalk.test(text) && !followup.test(text)) return null;
    // Dec 9 (founder test): "I want to plan changes to ..." and plain change requests ("change X to red") start a plan.
    // A plan only reads the code; nothing changes until the requester sends `go`.
    const planned=/^(?:(?:i|we)\s+(?:want|need|would like|'d like)\s+(?:to\s+)?|let'?s\s+|(?:can|could|would) you\s+|please\s+)?plan\b\s*(?:out\s+)?(?:(?:some\s+|a\s+)?changes?\s+(?:to|for|on)\s+)?([\s\S]*)$/i.exec(text);
    const change=/^(?:(?:can|could|would) you\s+|please\s+|(?:i|we)\s+(?:want|need|would like|'d like)\s+(?:you\s+)?(?:to\s+)?|let'?s\s+)?(?:change|make|update|add|remove|delete|rename|move|replace|fix|recolou?r|swap)\b/i.test(text);
    const request=planned ? planned[1].trim() : change ? text : '';
    if (request && !/^(?:hub|jarvis|arcade|lax|gym|brilliance)\b/i.test(request)) { cmd='plan'; arg=request; }
    else { cmd='chat'; arg=text; }
  }
  return rule.commands.includes(cmd) ? {cmd,arg,id} : null;
}
function founderDestinations(registry) {
  return [...(registry || [])].filter(([,rule])=>rule.profile==='bridges-founders' && rule.commands.includes('status')).map(([id])=>id);
}
module.exports = { profiles,load,gate,parse,inScope,founderDestinations };
