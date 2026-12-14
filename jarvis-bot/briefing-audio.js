'use strict';
const {promisify}=require('node:util');
const run=promisify(require('node:child_process').execFile);
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');

// Only the dashboard's fixed-vocabulary projection may reach speech.
// Generate a file silently. Do not play anything on the Mac's speakers.
async function synthesize(text,execute=run){
  if(typeof text!=='string' || !text.trim() || text.length>650 || /[\x00-\x1f[\]]/.test(text))throw Error('Invalid briefing');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'jarvis-brief-'));
  const input=path.join(dir,'brief.txt'),audio=path.join(dir,'brief.aiff');
  try{
    await fs.writeFile(input,text,{mode:0o600,flag:'wx'});
    await execute('/usr/bin/say',['-o',audio,'-f',input],{timeout:20000,maxBuffer:65536});
    const {stdout}=await execute('/opt/homebrew/bin/ffmpeg',
      ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',audio,'-t','60','-ac','1','-b:a','80k','-f','mp3','pipe:1'],
      {timeout:10000,encoding:'buffer',maxBuffer:1024*1024});
    if(!Buffer.isBuffer(stdout)||stdout.length<256)throw Error('No audio');
    return stdout;
  }finally{await fs.rm(dir,{recursive:true,force:true});}
}
module.exports={synthesize};
