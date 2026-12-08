'use strict';

// Only use the bot's own help text. Never turn model-generated suggestions into actions.
function hints(question, help) {
  const words = s => String(s).toLowerCase().match(/[a-z0-9]+/g) || [];
  const aliases = { email:'mail', gmail:'mail', emails:'mail', images:'imagine', image:'imagine',
    picture:'imagine', draw:'imagine', generate:'imagine', audio:'voice', transcript:'voice',
    attachments:'files', file:'files', search:'research', web:'research', learn:'training' };
  const terms = new Set(words(question).flatMap(w => [w, aliases[w]]).filter(w => w && w.length > 2 &&
    !'can you for the how what are and this that with your from'.split(' ').includes(w)));
  return help.split('\n').filter(line => line.startsWith('- ') && line.includes('`')).map(line => {
    const command = words(line.split('`')[1])[0];
    const score = (terms.has(command) ? 5 : 0) + [...new Set(words(line))].filter(w => terms.has(w)).length;
    return {line,score};
  }).filter(x => x.score).sort((a,b) => b.score-a.score).slice(0,3).map(x => x.line).join('\n').slice(0,900);
}
module.exports = { hints };

function status(home=require('node:os').homedir()) {
  const fs=require('node:fs'), path=require('node:path');
  const present=(...names)=>names.every(name=>{
    try { return fs.lstatSync(path.join(home,'hub',name)).isFile(); } catch { return false; }
  });
  const label=ok=>ok?'setup files present':'setup incomplete';
  return ['Local setup checks only. Connections and runtime success unverified.',
    'Images: '+label(present('mlx/images/ready','mlx/images/venv/bin/mflux-generate')),
    'Voice: '+label(fs.existsSync(path.join(home,'hub/mlx/voice/bin/python')) &&
      present('mlx/models/whisper-small/config.json') && fs.existsSync('/opt/homebrew/bin/ffmpeg')),
    ...['personal','bridges'].map(a=>a+' Gmail (drafts only): '+label(present('secrets/gmail-desktop.json','secrets/gmail-'+a+'.json')))
  ].join('\n');
}
module.exports.status=status;
