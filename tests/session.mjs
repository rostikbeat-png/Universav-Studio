import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,Script} from 'node:vm';
import {webcrypto} from 'node:crypto';
const html=readFileSync(new URL('../dist/Studio.html',import.meta.url),'utf8');
const code=html.split('<script>').pop().split('</script>')[0];
new Script(code);
const pack=JSON.parse(html.split('id="pack">')[1].split('</script>')[0]);
const ctx=createContext({console,crypto:webcrypto,structuredClone,TextEncoder,TextDecoder,atob,btoa,
 document:{documentElement:{hasAttribute:()=>false},addEventListener(){},getElementById:id=>id==='pack'?{textContent:JSON.stringify(pack)}:null,querySelector:()=>null,querySelectorAll:()=>[]},
 localStorage:{getItem:()=>null},window:{addEventListener(){}},location:{protocol:'file:'},innerWidth:1366,innerHeight:768,clearInterval,setTimeout,clearTimeout,URL,Blob});
const run=src=>runInContext(src,ctx);
run(code.split('(hosted ? localDesk.start() : init()).catch(fail);')[0]);
run(`p=blankProject(16);sel=3;editorSession=true;tab="studio";save=()=>{};render=()=>{};stop=()=>{};fail=e=>{throw e};
p.tracks[3].notes=[{n:70,s:0,d:6,v:.7},{n:72,s:16,d:4,v:.62}];
p.tracks[3].rack=[{id:'eq8',v:1,on:true,gains:[1,0,3,-2,0,2,1,-1]}];p.memo='моя нотатка';p.name='<test>';p.sections[0].title='Verse';
projects=[{x:p,id:p.id,updated:Date.now()}];`);
assert.ok(run("shelf().includes('&lt;test&gt;')&&shelf().includes('<rect')"));
run(`const root={innerHTML:""};document.getElementById=k=>['main','body'].includes(k)?root:null;wireTimeline=()=>{};`);
for(const expr of ['(arrange(),root.innerHTML)','(fxPanel(),root.innerHTML)','masthead()','homeMasthead()','homeHero()','transport()','shelf()','arrangementTools()','fxRail(current(),3)','clipControls()','producerTools()','coProducer.selector()','eqPanel(current().rack[0],0)']){
  for(const lang of ['en','uk']){
    run(`language='${lang}'`);
    const markup=run(expr);
    assert.ok(!markup.includes('d="undefined"'),expr);
    for(const m of markup.matchAll(/\son\w+="([^"]*)"/g))new Script('(function(event){'+m[1]+'})');
  }
}
run("document.getElementById=()=>null");
run("customCycle=[3,6];loop=true;loopMode='range'");
assert.equal(run("cycleRange().join()"),'32,96');
run("clipMode='mute';let button={style:{},classList:{add(){}}};clipAction(null,3,0,{clientWidth:160,getBoundingClientRect:()=>({left:0})},button);button.onclick({})");
assert.ok(run("current().notes.every(n=>n.muted)"));
assert.ok(run("midi(p).length<midi({...p,tracks:history[0].x.tracks}).length"));
run("recall()");
assert.ok(run("current().notes.every(n=>!n.muted)"));
run("clipMode='cut';clipAction(null,3,0,{clientWidth:160,getBoundingClientRect:()=>({left:0})},button);button.onclick({clientX:12})");
assert.equal(run("midiRegions(current()).length"),2);
const x=await run('fromJSON(JSON.parse(projectFile(p)))');
assert.equal(x.memo,'моя нотатка');assert.equal(x.tracks[3].rack[0].gains[2],3);assert.equal(x.sections[0].title,'Verse');
console.log('PASS integrated build, bilingual UI, handlers, cards, loop, clip mute, MIDI, undo, cut, EQ and project JSON');
const separate=run('separateSignal');
const L=new Float32Array(48713),R=new Float32Array(L.length);
for(let i=0;i<L.length;i++){
 const centre=Math.sin(i*2*Math.PI*960/48000)*.17,side=Math.sin(i*2*Math.PI*3160/48000)*.15;
 const bass=Math.cos(i*2*Math.PI*70/48000)*.12;
 L[i]=centre+bass+side;R[i]=centre+bass-side;
}
L[25000]=R[25000]=.99;
const stems=await separate(L,R,48000);
for(let i=0;i<L.length;i++)for(let c=0;c<2;c++)assert.ok(Math.abs(stems.reduce((sum,s)=>sum+s[c][i],0)-(c?R:L)[i])<1e-6);
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);
assert.ok(stems[0][0][25000]>.3);
assert.ok(rms(stems[1][0])>.05&&rms(stems[2][0])>.08&&rms(stems[3][0])>.06);
assert.ok(rms(stems[2][0].map((v,i)=>v-stems[2][1][i]))<.01);
console.log('PASS spectral masks, low band, transient, centre rejection of sides, exact recombination at edges and interior (<1e-6)');


if(process.argv[2]){
  const old=readFileSync(process.argv[2],'utf8').split('<script>').pop().split('</script>')[0];
  const oldContext=createContext({console,crypto:webcrypto,structuredClone,TextEncoder,TextDecoder,atob,btoa,
    document:{documentElement:{hasAttribute:()=>false},addEventListener(){},getElementById:id=>id==='pack'?{textContent:JSON.stringify(pack)}:null,querySelector:()=>null,querySelectorAll:()=>[]},
    localStorage:{getItem:()=>null},window:{addEventListener(){}},location:{protocol:'file:'},innerWidth:1366,innerHeight:768,clearInterval,setTimeout,clearTimeout,URL,Blob});
  const older=runInContext(old.split('(hosted ? localDesk.start() : init()).catch(fail);')[0]+
    '\n p=blankProject(24);p.tracks[3].notes=[{n:64,s:24,d:8,v:.8}];projectFile(p);',oldContext);
  const loaded=await run('fromJSON(JSON.parse('+JSON.stringify(older)+'))');
  assert.equal(loaded.sections[0].bars,24);
  assert.equal(loaded.tracks[3].notes[0].s,24);
  assert.equal(loaded.tracks[3].notes[0].n,64);
  console.log('PASS Previous build synthetic project roundtrip into 0.18');
}
const {normalizeJob}=await import('../server/vst.mjs');
const job={kind:'instrument',notes:[[69,0,1,.65]],duration:2};
assert.deepEqual(normalizeJob(job),job);
assert.throws(()=>normalizeJob({...job,duration:145}));
assert.throws(()=>normalizeJob({...job,notes:[[160,0,1,.5]]}));
console.log('PASS VST request constraints');
