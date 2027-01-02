import { instrument } from './studio-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,Script} from 'node:vm';
import {webcrypto} from 'node:crypto';
const html=readFileSync(new URL('../dist/Studio.html',import.meta.url),'utf8');
const code=html.split('<script>').pop().split('</script>')[0];
new Script(code);
const pack=JSON.parse(html.split('id="pack">')[1].split('</script>')[0]);
const ctx=createContext({HTMLElement:class{},customElements:{define(){}},console,crypto:webcrypto,structuredClone,TextEncoder,TextDecoder,atob,btoa,
 document:{documentElement:{hasAttribute:name=>name==='data-ukrainian'},addEventListener(){},getElementById:id=>id==='pack'?{textContent:JSON.stringify(pack)}:null,querySelector:()=>null,querySelectorAll:()=>[]},
 localStorage:{getItem:()=>null},window:{addEventListener(){}},location:{protocol:'file:'},innerWidth:1366,innerHeight:768,clearInterval,setTimeout,clearTimeout,URL,Blob});
const run=src=>runInContext(src,ctx);
run(instrument(code,false));
run(`documentStore.open(blankProject(16));editorSelection.track=3;tab="studio";save=()=>{};refreshProject=()=>{};stop=()=>{};fail=e=>{throw e};
p.tracks[3].notes=[{n:70,s:0,d:6,v:.7},{n:72,s:16,d:4,v:.62}];
p.tracks[3].rack=[{id:'eq8',v:1,on:true,gains:[1,0,3,-2,0,2,1,-1]}];p.memo='моя нотатка';p.name='<test>';p.sections[0].title='Verse';
projects=[{x:p,id:p.id,updated:Date.now()}];`);
// Exercise the real inline bundle, including the import from clip-regions to project-time.
assert.equal(run('secAt(p,0)'),run('p.sections[0]'),'scheduler keeps the same section object');
assert.ok(run(`(()=>{
  const song = structuredClone(p), length = bars(song), first = song.sections[0];
  copySectionToEnd(song,0);
  return song.sections.at(-1).start===length && bars(song)===length+first.bars &&
    song.tracks[3].notes.some(note=>note.s===length*16);
})()`),'copying a section appends its notes at the old end of the project');
assert.deepEqual(JSON.parse(run("JSON.stringify((({name,lanes,key,meter,bpm,duration,shared,role})=>[name,lanes[3][0],lanes[3][1].slice(0,12),key,meter,bpm,duration,shared,role])(homeView().rows[0]))")),
  ['<test>', 3, '111000001100', 'C maj', '4/4', 120, '00:32', false, 'owner'], 'a card draws the notes of every track');
run(`const root={innerHTML:"",querySelector:()=>null};document.getElementById=k=>['main','body','aside'].includes(k)?root:null;`);
assert.ok(run("studio.actions.effectsView().rack[0].gains.join() === '1,0,3,-2,0,2,1,-1'"));
assert.ok(run("studio.actions.timelineTools().total===16 && studio.actions.regionTools().exists"));
assert.ok(run("studio.actions.timelineTracks().lanes[3].effects[0]==='8-Band EQ'"));
for(const expr of ['(arrange(),root.innerHTML)','(fxPanel(),root.innerHTML)','homeMasthead()','transport()','(drawProducer(),root.innerHTML)']){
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
run("clipMode='mute';clipAction(3,0,0)");
assert.ok(run("current().notes.every(n=>n.muted)"));
assert.ok(run("midi(p).length<midi({...p,tracks:editHistory.past[0].x.tracks}).length"));
run("recall()");
assert.ok(run("current().notes.every(n=>!n.muted)"));
run("clipMode='cut';clipAction(3,0,1)");
assert.equal(run("midiRegions(current()).length"),2);
const x=await run('fromJSON(JSON.parse(projectFile(p)))');
assert.equal(x.memo,'моя нотатка');assert.equal(x.tracks[3].rack[0].gains[2],3);assert.equal(x.sections[0].title,'Verse');
console.log('PASS integrated build, bilingual UI, handlers, cards, loop, clip mute, MIDI, undo, cut, EQ and project JSON');
// Exercise the import boundary in the built app without opening a real database.
const importFixture = change => run(`(async () => {
  const data = JSON.parse(projectFile(blankProject(16)));
  ${change}
  return fromJSON(data);
})()`);
const legacy = await importFixture(`
  delete data.v;
  data.sections = [{name:'intro', bars:16}];
  data.tracks = data.tracks.slice(0, 6);
  data.tracks[1].drive = 0.4;
`);
assert.equal(legacy.v, 2);
assert.equal(legacy.tracks.length, 7);
assert.equal(legacy.tracks[5].inst, 'drum');
assert.equal(legacy.tracks[6].inst, 'audio');
assert.equal(legacy.tracks[1].rack.find(f => f.id === 'drive').v, 0.4);
const mapped = run(`(() => {
  const data = JSON.parse(projectFile(blankProject(16)));
  const target = Object.keys(bank)[0];
  const t = data.tracks[3];
  t.sample = t.map[60] = 'uOld';
  t.takes = [{n:60,s:0,d:1,v:1,src:'uOld',shift:50,fadeIn:99}];
  const prepared = prepareProjectImport(data, {
    scale, sectionNames, styleNames, schemeNames, progress, grooves, projectBase, uid, num, tr,
  });
  const result = finishProjectImport(prepared, {uOld:target}, {
    bank, num, tr, fx, fxnames, instruments, waveforms, soundProfiles,
    idsOf, track, kit, validMasterProcessing,
  });
  return { target, track:result.tracks[3] };
})()`);
assert.ok(mapped.target);
assert.equal(mapped.track.sample, mapped.target);
assert.equal(mapped.track.map[60], mapped.target);
assert.equal(mapped.track.takes[0].src, mapped.target);
assert.equal(mapped.track.takes[0].shift, 24);
assert.equal(mapped.track.takes[0].fadeIn, 30);
for (const [change, message] of [
  ['data.bpm = 301', 'Невірний проєкт'],
  ['data.tracks[0].map[128] = "uBad"', 'Мапа MIDI'],
  ['data.tracks[0].notes = [{n:60,s:256,d:1,v:1}]', 'Некоректна нота'],
  ['delete data.tracks[0].notes', 'Невірний проєкт'],
  ['data.tracks[2] = null', 'Невірний проєкт'],
  ['data.tracks[0].takes = [{n:60,s:0,d:1,v:1,src:"uMissing"}]', 'Немає семпла'],
]) await assert.rejects(importFixture(change), {message:run('tr(' + JSON.stringify(message) + ')')});
// Without a list of effects the studio takes its defaults. A broken list gets a message that names the place.
const full = await importFixture('delete data.master');
for (const change of ['data.master = null', 'delete data.master.rack; data.master.vol = 0.86', 'data.master = {vol:0.86,rack:null}'])
  assert.deepEqual(JSON.parse(JSON.stringify((await importFixture(change)).master)), JSON.parse(JSON.stringify(full.master)), change);
assert.ok(full.master.rack.some(f => f.id === 'limit' && !f.smooth));
assert.equal((await importFixture('delete data.master.rack; data.master.vol = 0.5')).master.vol, 0.5);
for (const change of ['delete data.tracks[1].rack', 'data.tracks[1].rack = null'])
  assert.equal((await importFixture(change)).tracks[1].rack.length, 0);
assert.equal((await importFixture('data.master.rack = []')).master.rack.length, 0, 'an empty list stays empty');
for (const bad of ['"x"', '{}', '5', '[null]', '["limit"]', '[[]]']) {
  await assert.rejects(importFixture('data.master.rack = ' + bad), {message:run('tr("Пошкоджено список ефектів:")+" "+tr("Майстер")')});
  await assert.rejects(importFixture('data.tracks[1].name = "Bass 7"; data.tracks[1].rack = ' + bad), /Bass 7$/);
}
await assert.rejects(importFixture('data.master = "loud"'), {message:run('tr("Пошкоджено список ефектів:")+" "+tr("Майстер")')});
console.log('PASS files without lists of effects open, damaged lists are named');
console.log('PASS legacy tracks, sample remapping, clip limits and invalid JSON project fields');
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
    document:{documentElement:{hasAttribute:name=>name==='data-ukrainian'},addEventListener(){},getElementById:id=>id==='pack'?{textContent:JSON.stringify(pack)}:null,querySelector:()=>null,querySelectorAll:()=>[]},
    localStorage:{getItem:()=>null},window:{addEventListener(){}},location:{protocol:'file:'},innerWidth:1366,innerHeight:768,clearInterval,setTimeout,clearTimeout,URL,Blob});
  const older=runInContext(old.split('(hosted ? localDesk.start() : init()).catch(fail);')[0]+
    '\n p=blankProject(24);p.tracks[3].notes=[{n:64,s:24,d:8,v:.8}];projectFile(p);',oldContext);
  const loaded=await run('fromJSON(JSON.parse('+JSON.stringify(older)+'))');
  assert.equal(loaded.sections[0].bars,24);
  assert.equal(loaded.tracks[3].notes[0].s,24);
  assert.equal(loaded.tracks[3].notes[0].n,64);
  console.log('PASS Previous build synthetic project roundtrip into 0.18');
}
// A short MIDI import has six bars. The second scheme change requests seven parts.
run(`drawProducer=()=>{};
  documentStore.open(blankProject());
  p.tracks[3].notes=[{n:60,s:0,d:1,v:.5}];
  documentStore.open(midiProject(midi(p),'Short MIDI'));`);
assert.equal(run('bars(p)'),6);
for (const scheme of [2,3]) {
  run("commit('Scheme',()=>{},false,variant('scheme').x)");
  assert.equal(run('p.scheme'),scheme);
  assert.equal(run('bars(p)'),6);
  assert.ok(run('p.sections.every(z=>z.bars>0)'));
  const reopened=await run('fromJSON(JSON.parse(projectFile(p)))');
  assert.deepEqual(reopened.sections,run('p.sections'));
  assert.deepEqual(reopened.tracks[3].notes,run('p.tracks[3].notes'));
}
console.log('PASS short MIDI import, two approved scheme changes and JSON reopen');
// On a server the browser keeps the sizes of the page and the metronome. What belongs to a person stays out of it.
{
  const settings=async(server,saved)=>{
    const store=new Map(Object.entries(saved).map(([k,v])=>['us2.'+k,JSON.stringify(v)]));
    Object.assign(globalThis,{document:{documentElement:{hasAttribute:name=>server&&name==='data-local'}}});
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});
    const state=await import('../src/state.js?'+(server?'server':'offline'));
    for(const k of ['laneHeight','countIn','favs','favs.ann','config'])state.remember(k,'new');
    return [state.layoutState.laneHeight,state.playbackState.countIn,state.pref('favs',[]).length,Object.fromEntries([...store].map(([k,v])=>[k.slice(4),JSON.parse(v)]))];
  };
  const saved={laneHeight:'low',countIn:2,favs:['a'],config:'old'};
  assert.deepEqual(await settings(true,saved),['low',2,0,{laneHeight:'new',countIn:'new',favs:['a'],config:'old','favs.ann':'new'}]);
  assert.deepEqual(await settings(false,saved),['low',2,3,{laneHeight:'new',countIn:'new',favs:'new',config:'old','favs.ann':'new'}]);
  delete globalThis.document;delete globalThis.localStorage;
}
console.log('PASS settings that a browser keeps with and without the server');
const {normalizeJob}=await import('../server/vst.ts');
const job={kind:'instrument',notes:[[69,0,1,.65]],duration:2};
assert.deepEqual(normalizeJob(job),job);
assert.throws(()=>normalizeJob({...job,duration:145}));
assert.throws(()=>normalizeJob({...job,notes:[[160,0,1,.5]]}));
console.log('PASS VST request constraints');
