'use strict';
// Run in an isolated child. Serve only regular built assets through Playwright interception.
const fs=require('node:fs');
const path=require('node:path');
const origin='http://127.0.0.1:5173';
const sizes=[{width:1440,height:900},{width:390,height:844}];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
  '.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json'};

function asset(root,url) {
  const u=new URL(url);
  if(u.origin!==origin || u.username || u.password)return null;
  const name=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if(!/^[\w-]+(?:\/[\w-]+)*\.[a-z0-9]+$/i.test(name))return null;
  const contentType=types[path.extname(name)];
  if(!contentType)return null;
  try {
    const file=path.join(root,name);
    if(fs.realpathSync(file)!==file)return null;
    const info=fs.statSync(file);
    if(!info.isFile() || info.size>12*1024*1024 || info.nlink!==1)return null;
    return {body:fs.readFileSync(file),contentType};
  } catch {return null;}
}

async function measure(browser,root,viewport) {
  const phone=viewport.width<600;
  const context=await browser.newContext({viewport,hasTouch:phone,offline:true,serviceWorkers:'block',acceptDownloads:false});
  let stage='loading',error=false;
  try {
    await context.route('**/*',async route=>{
      const req=route.request();
      const data=req.method()==='GET' && asset(root,req.url());
      if(!data)return route.abort();
      await route.fulfill({...data,headers:{'Content-Security-Policy':"connect-src 'none'; frame-src 'none'; form-action 'none'; object-src 'none'"}});
    });
    await context.routeWebSocket('**/*',socket=>socket.close());
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',()=>{error=true;});
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
    const catalog=pressed=>page.getByRole('button',{name:'Browse catalog',exact:true,pressed});
    const browse=catalog(false);
    const check=async (locator,view)=>{
      stage=view+' missing control';
      await locator.waitFor({state:'visible'});
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
      stage=view+' overflow';
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))return false;
      stage=view+' clipped control';
      const box=await locator.boundingBox();
      if(!box || box.width<1 || box.height<1 || box.x< -1 || box.x+box.width>viewport.width+1)return false;
      stage=view+' blocked control';
      if(phone)await locator.tap({trial:true});else await locator.click({trial:true});
      return true;
    };
    if(!await check(browse,'home'))return stage;
    stage='opening catalog';
    if(phone)await browse.tap();else await browse.click();
    await catalog(true).waitFor({state:'visible'});
    if(!await check(page.getByRole('button',{name:/^View /}).first(),'catalog'))return stage;
    return error?'page error':'passed';
  } catch {return stage;}
  finally {await context.close();}
}

async function run(browser,root) {
  const results=[];
  for(const viewport of sizes)results.push(await measure(browser,root,viewport));
  return results;
}

function evidence(raw){
  const unverified={status:'unverified',reason:'layout check unavailable'};
  let results;
  try {results=JSON.parse(raw);}catch{return unverified;}
  if(!Array.isArray(results) || results.length!==sizes.length || results.some(s=>typeof s!=='string' ||
    !/^(?:passed|loading|page error|opening catalog|(?:home|catalog) (?:missing control|overflow|clipped control|blocked control))$/.test(s)))return unverified;
  const failures=results.flatMap((s,i)=>s==='passed'?[]:[(i?'phone':'desktop')+' '+s]);
  if(!failures.length)return {status:'passed',passed:2,skipped:0};
  const defect=results.some(s=>/overflow|clipped control|blocked control/.test(s));
  return {status:defect?'failed':'unverified',reason:defect?'layout defect':'layout check unavailable',detail:failures.join(', ')};
}

async function main(){
  const root=path.join(fs.realpathSync(process.cwd()),'dist');
  if(!asset(root,origin+'/'))throw Error('Build unavailable');
  const {webkit}=require(path.join(process.argv[2],'node_modules','@playwright','test'));
  const browser=await webkit.launch({headless:true});
  try {console.log(JSON.stringify(await run(browser,root)));}
  finally {await browser.close();}
}
if(require.main===module)main().catch(()=>{console.error('Layout runner unavailable');process.exitCode=1;});
module.exports={asset,run,evidence};
