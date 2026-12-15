'use strict';
const PROJECTS = {
  trading: 'ai-daytrading-bot', 'trading-bot': 'ai-daytrading-bot', 'ai-daytrading-bot': 'ai-daytrading-bot', desk: 'ai-daytrading-bot',
  retro: 'retro-game-platform', arcade: 'retro-game-platform', 'retro-game-platform': 'retro-game-platform', rewind: 'retro-game-platform',
  crease: 'the-crease', 'the-crease': 'the-crease',
  x3: 'x3-discord-admin-ai', 'x3-discord-admin-ai': 'x3-discord-admin-ai', gym: 'x3-discord-admin-ai',
  sixes: 'lax-sixes', 'lax-sixes': 'lax-sixes', lax: 'lax-sixes', lacrosse: 'lax-sixes', unreal: 'lax-sixes',
  'bridges-test': 'bridges-test', bridgestest: 'bridges-test', 'bridges-test-copy': 'bridges-test',
  bridges: 'bridges-app', 'bridges-app': 'bridges-app', btb: 'bridges-app', brilliance: 'bridges-app', bridgemetric: 'bridges-app',
  hub: 'server-hub', 'server-hub': 'server-hub', updater: 'server-hub', jarvis: 'server-hub',
  'rewind-arcade': 'retro-game-platform', platform: 'retro-game-platform', 'trading-desk': 'ai-daytrading-bot',
  daytradingbot: 'ai-daytrading-bot', daytrading: 'ai-daytrading-bot', tradingbot: 'ai-daytrading-bot', 'day-trading': 'ai-daytrading-bot', 'daytrading-bot': 'ai-daytrading-bot',
  'crease-engine': 'the-crease', 'content-engine': 'the-crease', highlights: 'the-crease', 'lax-sixes-game': 'lax-sixes', 'x3-bot': 'x3-discord-admin-ai',
};
const NAME_OF = { 'bridges-test': 'bridges-test', 'bridges-app': 'bridges', 'server-hub': 'hub', 'ai-daytrading-bot': 'trading', 'retro-game-platform': 'retro', 'the-crease': 'crease', 'x3-discord-admin-ai': 'x3', 'lax-sixes': 'sixes' };
const STALE_DAYS = 14; // tasks untouched this long leave "what needs me" (they stay in `tasks` and `details`)
const lastTouched = t => Math.max(...[t.created, t.approved, t.finished, t.merged].map(x => Date.parse(x || '') || 0));
const isStale = t => { const at = lastTouched(t); return at > 0 && Date.now() - at > STALE_DAYS * 864e5; }; // no date recorded: never stale
module.exports={PROJECTS,NAME_OF,STALE_DAYS,lastTouched,isStale};
