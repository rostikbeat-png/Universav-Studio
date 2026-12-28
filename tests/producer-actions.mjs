import {createEditorSelection} from '../src/core/editor-selection.ts';
import {createDocumentStore} from '../src/core/document-store.ts';
import {createEditorNavigation} from '../src/core/editor-navigation.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createProjectRows} from '../src/core/project-rows.ts';
import {createEditHistory} from '../src/core/edit-history.ts';
import * as comparison from '../src/core/project-similarity.ts';
import * as composition from '../src/core/composition.ts';
import * as musicTheory from '../src/core/music-theory.ts';
import {bars,unit,secAt} from '../src/core/project-time.ts';
import {createProjectCommands} from '../src/core/project-commands.ts';

// Test public commands against the actual music model, real commit/undo and
// project serializer. No audio playback, external calls or user database.
const source=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const pack=source('pack.json');
function fixture(hosted=false){
  const c=createContext({createProjectRows,createEditHistory,createDocumentStore,createEditorSelection,createEditorNavigation,createProjectCommands,...comparison,...composition,...musicTheory,console,structuredClone,crypto:webcrypto,bars,unit,secAt,
    document:{documentElement:{hasAttribute:()=>hosted},getElementById:id=>id==='pack'?{textContent:pack}:null,querySelector:()=>null},
    localStorage:{getItem:()=>null,setItem:()=>{}},language:'en',labels:x=>x,tr:x=>x,locale:()=> 'en-US',
    stop:()=>{},render:()=>{},resetPick:()=>{},updateUndo:()=>{},fail:e=>{throw e},
    saves:0,cursor:0,account:'fixture-owner'});
  c.window={addEventListener(){}};
  const run=expr=>runInContext(expr,c);
  run(`const localDesk={profile:()=>({id:account})}`);
  for(const name of ['music.js','io.js','bridge.js','producer-actions.js'])run(source(name));
  run(`save=()=>{saves++};documentStore.open(blankProject());p.tracks[3].notes=[{s:.3,n:60,d:.5,v:.5},{s:16.4,n:65,d:.5,v:.6}];p.tracks[3].regions=[{start:0,bars:2}]`);
  const json=expr=>JSON.parse(run(`JSON.stringify(${expr})`));
  const state=()=>run('JSON.stringify(p)');
  const rejected=(expr,re)=>{const before=state(),revision=run('rev');assert.throws(()=>run(expr),re);assert.equal(state(),before);assert.equal(run('rev'),revision);};
  return {run,json,state,rejected};
}
const {run,json,state,rejected}=fixture();
const baseline=state();
run(`let plan=producerActions.preview('tempo 128; 4 quantize 1 bars 1-2; 4 transpose +2; 4 velocity 80; master gain 75; 4 fx verb 30; 4 automation 1 85; add track synth Fixture')`);
assert.equal(state(),baseline,'preview never mutates the project');
assert.equal(run('saves'),0);
assert.equal(run('plan.changes'),8);
assert.ok(run('Object.isFrozen(plan)&&Object.isFrozen(plan.summary)&&plan.summary.every(Object.isFrozen)'));
assert.ok(run('producerActions.isCurrent(plan)'));
assert.equal(run('producerActions.apply(plan)'),true);
assert.deepEqual(json('[p.bpm,p.master.vol,p.tracks[3].auto[0],p.tracks.length,p.tracks[7].notes.length,editHistory.past.length,rev,saves]'),[128,.75,.85,8,0,1,1,1]);
assert.deepEqual(json('p.tracks[3].notes'),[{s:0,n:62,d:.5,v:.8},{s:16,n:67,d:.5,v:.8}]);
assert.deepEqual(json('p.tracks[3].rack.at(-1)'),{id:'verb',v:.3,on:true});
rejected('producerActions.apply(plan)',/already used/);
run('recall()');assert.equal(state(),baseline,'one undo restores exact original content');
run('recall(0,true)');assert.equal(run('p.bpm'),128);run('recall()');

// Natural command grammar is bilingual and strictly bounded, not a chatbot.
run(`plan=producerActions.preview('встанови темп на 100 BPM; 4 панорама -20; свінг 15');producerActions.apply(plan)`);
assert.deepEqual(json('[p.bpm,p.tracks[3].pan,p.swing]'),[100,-.2,.15]);
run('recall()');assert.equal(state(),baseline);
run(`p.sections=[{id:'i',start:0,bars:4},{id:'v',start:4,bars:12}];plan=producerActions.preview([{op:'automation',track:4,bar:6,value:120},{op:'fx',track:'master',effect:'limit',value:90,on:false}]);producerActions.apply(plan)`);
assert.equal(run('p.tracks[3].auto[4]'),1.2);
assert.equal(run('p.tracks[3].auto[5]'),undefined);
assert.deepEqual(json('p.master.rack[0]'),{id:'limit',v:.9,on:false,smooth:true});
run(`documentStore.open(JSON.parse(${JSON.stringify(baseline)}))`);

// Exact clips: copy duplicates source only; split adds boundaries; move changes
// start times and refuses occupied destinations. Undo operates transactionally.
run(`plan=producerActions.preview('кліп 4 копіюй 1 у 5; clip 4 split 5 at 6; clip 4 move 6 to 9');producerActions.apply(plan)`);
assert.deepEqual(json('p.tracks[3].regions.sort((a,b)=>a.start-b.start)'),[{start:0,bars:2},{start:4,bars:1},{start:8,bars:1}]);
assert.deepEqual(json('p.tracks[3].notes.map(n=>[n.s,n.n,n.d,n.v])'),[[.3,60,.5,.5],[16.4,65,.5,.6],[64.3,60,.5,.5],[128.4,65,.5,.6]]);
rejected(`producerActions.preview('clip 4 copy 1 to 5')`,/occupies/);
run('recall()');assert.equal(state(),baseline);

// Audio event metadata only: no mock/song samples or external downloads.
run(`p.tracks[6].notes=[{s:0,d:32,n:60,v:.94,src:'fixture-a',sync:false,from:0,to:4}];
  plan=producerActions.preview([{op:'clip',action:'split',track:7,bar:1,to:2},{op:'clip',action:'copy',track:7,bar:2,to:5}]);producerActions.apply(plan)`);
assert.deepEqual(json('p.tracks[6].notes.map(n=>[n.s,n.d,n.from,n.to,n.src])'),[[0,16,0,2,'fixture-a'],[16,16,2,4,'fixture-a'],[64,16,2,4,'fixture-a']]);
run(`plan=producerActions.preview('tempo 60');producerActions.apply(plan)`);
assert.deepEqual(json('p.tracks[6].notes.map(n=>n.d)'),[8,8,8]);
run('p.tracks[6].lock=true');rejected(`producerActions.preview('tempo 90')`,/locked audio/);
run(`documentStore.open(JSON.parse(${JSON.stringify(baseline)}))`);

// Locked/stale/forged transactions cannot mutate even after valid first ops.
run('p.tracks[3].lock=true');
rejected(`producerActions.preview('tempo 140; 4 transpose 2')`,/Locked track/);
rejected(`producerActions.preview('key D minor')`,/locked notes/);
run('p.tracks[3].lock=false;plan=producerActions.preview("4 gain 55")');
run('p.tracks[3].lock=true');assert.equal(run('producerActions.isCurrent(plan)'),false);
rejected('producerActions.apply(plan)',/changed/);
run('p.tracks[3].lock=false;plan=producerActions.preview("4 gain 55");producerActions.cancel(plan)');
rejected('producerActions.apply(plan)',/already used/);
run('plan=producerActions.preview("4 gain 55")');rejected('producerActions.apply(copy(plan))',/already used/);
run('rec={state:"recording"}');rejected('producerActions.apply(plan)',/Finish recording/);run('rec=null;producerActions.cancel(plan)');
run(`plan=producerActions.preview('tempo 140');documentStore.edit('revision bump',()=>{},'fixture')`);rejected('producerActions.apply(plan)',/changed/);
run(`plan=producerActions.preview('tempo 140');documentStore.open(copy(p))`);rejected('producerActions.apply(plan)',/changed/);
for(const bad of [
  `{op:'mix',track:4,field:'__proto__',value:20}`,
  `{op:'tempo',value:999}`,
  `{op:'track',inst:'synth',name:'X',execute:'arbitrary'}`,
  `{op:'fx',track:'master',effect:'limit',value:10}`,
  `{op:'transpose',track:1,semitones:12}`,
  `'download https://example.invalid'`,
  `'master pan 20'`
])rejected('producerActions.preview('+bad+')',/./);

// Variation uses only existing notes; note count and duration remain intact.
run(`documentStore.open(JSON.parse(${JSON.stringify(baseline)}));plan=producerActions.preview('4 variation humanize');producerActions.apply(plan)`);
assert.equal(run('p.tracks[3].notes.length'),2);
assert.deepEqual(json('p.tracks[3].notes.map(n=>[n.n,n.d])'),[[60,.5],[65,.5]]);
assert.notEqual(state(),baseline);run('recall()');
run(`plan=producerActions.preview('4 variation octave');producerActions.apply(plan)`);
assert.deepEqual(json('p.tracks[3].notes.map(n=>n.n)'),[60,77]);run('recall()');
run(`p.tracks[3].notes=[{s:.1,d:.4,n:60,v:.5},{s:.9,d:.4,n:60,v:.5}]`);
rejected(`producerActions.preview('4 quantize 2')`,/same-pitch overlap/);
run(`p.tracks[3].notes=[{s:0,d:.5,n:127,v:.5}]`);rejected(`producerActions.preview('4 transpose 1')`,/MIDI 0–127/);

const h=fixture(true);
h.run(`let preview=producerActions.preview('tempo 140');account='other-session'`);
h.rejected('producerActions.apply(preview)',/changed/);
console.log('PASS CoProducer studio actions: real commit/undo/redo, bilingual commands, track/tempo/key/swing, MIDI edits, clip moves/splits/copies, effects/master/mix/section automation, bounds, collisions, locked/stale/canceled/forged/session-safe plans');

{
  const {run, json, state} = fixture();
  const baseline = state();
  run("const failures=[]; fail=e=>failures.push(e.message); let paints=0; render=()=>paints++");
  run("commit('invalid',()=>{p.bpm=177;throw Error('invalid')})");
  assert.equal(state(),baseline);
  assert.deepEqual(json('[rev,editHistory.past.length,saves,paints]'),[0,0,0,0]);
  run("render=()=>{throw Error('paint')};commit('valid',()=>p.bpm=177)");
  assert.deepEqual(json('[p.bpm,rev,editHistory.past.length,saves]'),[177,1,1,1]);
  run("render=()=>paints++;save=()=>{throw Error('storage')};recall()");
  assert.equal(state(),baseline);
  assert.deepEqual(json('[rev,editHistory.past.length,editHistory.future.length,paints,offlineFailures.has(p.id)]'),[2,0,1,1,true]);
  assert.deepEqual(json('failures'),['invalid','paint','storage']);
  run('save=()=>saves++;recall(0,true)');
  assert.deepEqual(json('[p.bpm,rev,editHistory.past.length,saves,paints]'),[177,3,1,2,2]);
  console.log('PASS failed edits roll back, published edits survive paint and save failures with usable undo and redo');
}
