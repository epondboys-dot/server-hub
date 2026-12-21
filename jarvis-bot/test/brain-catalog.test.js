'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const {personalPages,fileCount,matchingFiles}=new Function(slice('function kindOf','const sizeOf=')+slice('function personalPages','function itemsFor')+
  slice('function matchingFiles','function openCatalog')+';return {personalPages,fileCount,matchingFiles}')();
test('personal catalog filters company and unknown projects before counts, links and search',()=>{
  const data=['hub','trading','x3','sixes','retro','crease','bridges','bridges-test','other'].map(key=>({key,name:key,
    library:[{name:'Tutorial 2.mp4',group:'Videos'},{name:'BTB_plan'}],outputs:[{task:'T456',name:'My result'}],
    drive:[{account:'bridges',name:'Minutes'},{account:'personal',name:'Agenda'}],
    links:[{label:'PR #63',url:'https://example.com'},{label:'Bridges meeting',url:'https://example.com'}]}));
  const pages=personalPages(data);
  assert.equal(pages.length,6);assert.equal(fileCount(pages),18);
  assert.doesNotMatch(JSON.stringify(pages),/bridges|BTB|Minutes|meeting/i);
  assert.equal(matchingFiles(pages[0],'tutorial HUB','Videos').library.length,1);
  assert.equal(matchingFiles(pages[0],'video','').library.length,1);
  assert.equal(matchingFiles(pages[0],'t456','').outputs.length,1);
  assert.equal(matchingFiles(pages[0],'63','Merged PRs').links.length,1);
  assert.equal(matchingFiles(pages[0],'63','Videos').links.length,0);
  assert.equal(data[6].drive.length,2);
});
test('indexed titles are grouped once, sorted naturally and searchable without the path',()=>{
  const organize=new Function(slice('function organizeTitles','function openCatalog')+';return organizeTitles')();
  assert.deepEqual(organize(['Test10.md','Plan.md','Test2.md','Readme.md','Guide.txt','Notes.txt']),[
    ['Start here',['Readme.md']],['Plans & decisions',['Plan.md']],['Guides',['Guide.txt']],
    ['Checks & reports',['Test2.md','Test10.md']],['Reference',['Notes.txt']]]);
});
test('overview previews are bounded independently of the searchable catalog',()=>{
  const element=(tag,text)=>({tag,text});
  const build=new Function('element','fileList','linkList',
    "const ART_GROUPS=['Videos'];"+slice('function projectGroups','function repairRows')+';return artifactParts')(element,x=>x,x=>x);
  const page={key:'hub',library:Array.from({length:30},(_,i)=>({group:'Videos',name:'file '+i,at:i+1})),links:[{url:'https://example.com'}]};
  const preview=build([page],4),full=build([page]);
  assert.equal(preview.count,30);
  assert.equal(preview.parts[1].length,4);
  assert.equal(preview.parts[1][0].item.name,'file 29');
  assert.equal(full.parts[1].length,30);
  assert.equal(full.parts[3].length,1);
});
test('phone labels move clear of controls and hide when no open slot fits',()=>{
  const slot=new Function(slice('function labelSlot','function placeLabels')+';return labelSlot')();
  const stage={l:0,t:56,r:390,b:280};
  const toolbar={x:340,y:180,w:90,h:190};
  const first=slot(310,180,120,24,stage,[toolbar]);
  assert.ok(first.x+60<295);
  assert.equal(slot(310,180,120,24,stage,[toolbar,{x:150,y:165,w:300,h:230}]),null);
});
test('zoom threshold goes home from a deep file and clears residual pinch',()=>{
  let resets=0;
  const goal={dist:3},pointers=new Map([[1,true]]);
  const zoom=new Function('goal','pointers','fullBrain',
    "let lastManipulation,dragged,lastTap,pinch;const focus={kind:'node'};"+
    slice('function zoomBy','function nearestRegion')+';return zoomBy')(goal,pointers,()=>resets++);
  zoom(1.1);assert.equal(resets,0);
  zoom(1.3);assert.equal(resets,1);assert.equal(pointers.size,0);
});
