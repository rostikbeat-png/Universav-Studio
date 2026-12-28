import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {assistant} from '../server/ai.ts';
import { openai } from '../server/provider.ts';
import {validateActions,actionSnapshot,actionSchema,actionModelSchema} from '../server/action-protocol.ts';
import {paidConsent} from '../src/mix-plan.mjs';
import {project} from './project.mjs';
import {owner} from './ai-fixture.mjs';

const model='gpt-6.3-astra';
const env={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',
  STUDIO_OPENAI_PAID:'1',STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:model};
const user={id:1,email:owner,google:owner}, x=structuredClone(project), id=randomUUID();
x.tracks[0].lock=false;
const steps=(...actions)=>({actions,skipped:[]});
const valid=steps({op:'mix',track:1,field:'gain',value:65});
let response=valid,calls=0,payload;
const provider=openai(env,async(url,o)=>{
  calls++; assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(o.redirect,'error');payload=JSON.parse(o.body);
  return Response.json({status:'completed',model,output:[{type:'message',role:'assistant',status:'completed',
    content:[{type:'output_text',text:JSON.stringify(response)}]}]});
});
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE users(id INTEGER,spent INTEGER,period INTEGER); INSERT INTO users VALUES(1,0,0); CREATE TABLE projects(owner INTEGER,id TEXT,version INTEGER,data TEXT);');
db.prepare('INSERT INTO projects VALUES(1,?,1,?)').run(id,JSON.stringify(x));
let now=86400000;
const ai=assistant({db,clock:()=>now,daily:8,env,provider});
const call=(extra={},who=user)=>ai.route('/api/actions',{id,version:1,model,prompt:'lower first channel',request:randomUUID(),consent:paidConsent,...extra},()=>who,'session');
await assert.rejects(call({consent:true}),{status:400});
await assert.rejects(call({}, {...user,google:null}),{status:403});
assert.equal(calls,0);
const {token,plan}=await call();
assert.deepEqual(plan,valid);
assert.equal(payload.text.format.name,'studio_actions');
assert.equal(payload.text.format.strict,true);
assert.deepEqual(JSON.parse(payload.input),{prompt:'lower first channel',metadata:actionSnapshot(x)});
// Any words about music reach the model, a link does not.
await call({prompt:'повтори приспів у кінці'});
await call({prompt:'зроби звук як у Travis Scott: більше реверу'});
await assert.rejects(call({prompt:'як тут https://evil.invalid'}),{status:400});
db.prepare('UPDATE users SET spent=1').run();
assert.deepEqual(payload.tools,[]);
assert.equal(payload.store,false);
assert.ok(!JSON.stringify(actionSnapshot(x)).includes('"notes"'));
const approve=(path='/api/actions/approve',p=plan)=>ai.route(path,{id,version:1,token,plan:p},()=>user,'session');
await assert.rejects(approve('/api/mix/approve'),{status:409});
await assert.rejects(approve('/api/actions/approve',steps({op:'mix',track:1,field:'gain',value:0})),{status:409});
assert.deepEqual(await approve(),{plan});
await assert.rejects(approve(),{status:409});
assert.equal(db.prepare('SELECT spent FROM users').get().spent,1);
assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM projects').get().data),x);
now+=61000;response={actions:[],skipped:['time_signature']};
assert.deepEqual((await call()).plan,response,'the model can say that nothing is possible');
assert.equal(db.prepare('SELECT spent FROM users').get().spent,2);
db.exec('UPDATE users SET spent=1');
response={actions:valid.actions};now+=61000;
await assert.rejects(call(),{status:502});
response=steps({op:'bogus'});now+=61000;
await assert.rejects(call(),{status:502});
assert.equal(db.prepare('SELECT spent FROM users').get().spent,1);
const locked=structuredClone(x);locked.tracks[0].lock=true;
assert.throws(()=>validateActions(valid,locked));
assert.throws(()=>validateActions(steps({op:'tempo',value:100}),locked));
assert.throws(()=>validateActions(steps({op:'mix',track:1,field:'gain',value:136}),x));
assert.throws(()=>validateActions(steps({op:'clip',action:'copy',track:1,bar:1,to:512}),x));
const snapshot=actionSnapshot(locked);
assert.equal(snapshot.lockedCount,1);
assert.deepEqual(snapshot.tracks.map(t=>t.index),[2,3,4,5,6,7]);
assert.deepEqual(Object.keys(snapshot.tracks[0]).sort(),['events','gain','index','instrument','kind','mute','pan','role','solo']);

const master={op:'mix',track:'master',field:'gain',value:135};
const grid={op:'quantize',track:1,from:1,to:4,grid:0.5};
const batch=steps(...Array(12).fill(master));
assert.equal(validateActions(batch,x),batch);
assert.doesNotThrow(()=>validateActions(steps(grid,master),x));
for(const bad of [
  null, {actions:[]}, steps(), {actions:[master]}, {actions:[master],skipped:null}, {actions:[],skipped:['notes please']},
  {actions:[master],skipped:['<b>locked</b>']}, {actions:[master],skipped:Array(7).fill('locked')}, {actions:[master],skipped:[],note:'x'},
  steps(...batch.actions,master),
  steps({...master,field:'pan',value:0}),
  steps({...grid,extra:true}), steps({...grid,grid:0.25}),
  steps({op:'mix',track:1,field:'mute',value:1}),
  steps({op:'section',action:'remove',section:0}), steps({op:'section',action:'remove',section:1,to:2}),
  steps({op:'section',action:'title',section:1,title:'Mine'}), steps({op:'section',action:'insert',to:1,bars:0,kind:'verse'}),
  steps({op:'section',action:'kind',section:1,kind:'plain'}), steps({op:'dropout',track:1,from:1,to:2,action:'delete'}),
  steps({op:'sound',track:2,sound:'v284'}), steps({op:'kit',track:1,kit:6}), steps({op:'kit',track:1,kit:1.5}),
  steps({op:'fade',track:7,bar:1,side:'in',seconds:31}), steps({op:'fade',track:7,bar:1,side:'in',seconds:'2'}),
  steps({op:'rename',track:2,name:'Buy at my shop'}), steps({op:'arrangement',sections:[]}), steps({op:'instrument',track:2,inst:'synth'}),
]) assert.throws(()=>validateActions(bad,x),/Invalid action structure/);
for(const range of [{from:3,to:2},{from:1,to:5}])
  assert.throws(()=>validateActions(steps({...grid,...range}),x),/Invalid bar range/);
const audio=structuredClone(x);
audio.tracks[0].inst='audio';
assert.throws(()=>validateActions(steps(grid),audio),/Not a MIDI track/);
const almostFull={...x,tracks:Array(79).fill(x.tracks[0])};
const add={op:'track',inst:'synth',name:'Synth'};
assert.doesNotThrow(()=>validateActions(steps(add),almostFull));
assert.throws(()=>validateActions(steps(add,add),almostFull),/Track limit/);

// Sections, parts and sounds. Numbers of an action mean the song after the actions before it.
const songOf=(...sections)=>({...structuredClone(x),sections});
const two=songOf({id:'i',start:0,bars:4},{id:'v',start:4,bars:8,plain:true});
two.tracks[1].inst='drum';two.tracks[6].inst='audio';two.tracks[2].inst='sample';
const kindsOf=['audio','drum','sample'].map(inst=>two.tracks.findIndex(t=>t.inst===inst)+1);
const [vocal,drums,keys]=kindsOf;
assert.ok(kindsOf.every(Boolean));
const section=(action,more)=>({op:'section',action,...more});
for(const good of [
  steps(section('move',{section:1,to:2}),section('copy',{section:2,to:3,variation:'humanize'}),section('kind',{section:3,kind:'chorus'})),
  steps(section('insert',{to:3,bars:4,kind:'bridge'}),section('resize',{section:3,bars:8}),{op:'dropout',track:drums,from:13,to:20,action:'drop'}),
  steps({op:'sound',track:keys,sound:'piano'},{op:'kit',track:drums,kit:5},{op:'fade',track:vocal,bar:1,side:'out',seconds:1.5}),
  steps({op:'rename',track:'project',name:'quoted'},{op:'rename',track:keys,name:'Keys'}),
  {actions:[],skipped:['time_signature']}, {actions:[master],skipped:['new_notes','unclear']},
]) assert.equal(validateActions(good,two),good);
for(const [bad,message] of [
  [steps(section('remove',{section:3})),/Invalid section/],
  [steps(section('remove',{section:1}),section('remove',{section:1})),/Last section/],
  [steps(section('move',{section:1,to:3})),/section position/],
  [steps(section('copy',{section:1,to:4,variation:'none'})),/section position/],
  [steps(section('resize',{section:1,bars:505})),/Too many bars/],
  [steps(section('remove',{section:2}),{op:'dropout',track:drums,from:5,to:5,action:'drop'}),/Invalid bar range/],
  [steps({op:'sound',track:drums,sound:'piano'}),/Wrong track type/],
  [steps({op:'kit',track:keys,kit:1}),/Wrong track type/],
  [steps({op:'fade',track:keys,bar:1,side:'in',seconds:1}),/Wrong track type/],
  [steps({op:'rename',track:'project',name:'Bass'}),/quoted/],
]) assert.throws(()=>validateActions(bad,two),message);
const guarded=structuredClone(two);guarded.tracks[keys-1].lock=true;
assert.throws(()=>validateActions(steps(section('move',{section:1,to:2})),guarded),/locked tracks/);
for(const a of [{op:'sound',track:keys,sound:'fm'},{op:'dropout',track:keys,from:1,to:1,action:'drop'},{op:'rename',track:keys,name:'Keys'}])
  assert.throws(()=>validateActions(steps(a),guarded),/Track unavailable/);
assert.doesNotThrow(()=>validateActions(steps(section('kind',{section:1,kind:'outro'})),guarded));
two.sections[0].title='Private words';two.name='Private song';
assert.deepEqual(actionSnapshot(two).sections,[{kind:'intro',from:1,to:4},{kind:'plain',from:5,to:12}]);
assert.ok(!JSON.stringify(actionSnapshot(two)).includes('Private'));

// Strict structured outputs: every object lists all its fields, no free text, and the schema stays small.
for(const schema of [actionSchema,actionModelSchema])(function strict(s){
  if(s.type==='object'){assert.equal(s.additionalProperties,false);assert.deepEqual(s.required,Object.keys(s.properties));Object.values(s.properties).forEach(strict);}
  else if(s.anyOf)s.anyOf.forEach(strict);
  else if(s.type==='array')strict(s.items);
  else assert.ok(s.type!=='string'||s.enum?.length);
})(schema);
// Groq refuses a choice where two variants have the same "op", and a list of numbers with 0.5 and 1.
const ops=actionModelSchema.properties.actions.items.anyOf.map(c=>c.properties.op.enum);
assert.ok(ops.every(list=>list.length===1));assert.equal(new Set(ops.flat()).size,ops.length);
assert.ok(!/"enum":\[[\d.]/.test(JSON.stringify(actionModelSchema)));
assert.ok(JSON.stringify(actionModelSchema).length<9500);
assert.ok(JSON.stringify(actionSchema).length<9500);
assert.ok(JSON.stringify(steps(...Array(12).fill(section('copy',{section:512,to:512,variation:'humanize'})))).length<4096);

const disabled=assistant({db,clock:()=>now,daily:8,env:{...env,STUDIO_OPENAI_PAID:'0'},provider:null});
await assert.rejects(disabled.route('/api/actions',{id,version:1,model,prompt:'lower first channel',request:randomUUID(),consent:paidConsent},()=>user,'session'),{status:403});
db.close();
console.log('PASS actions: strict structured commands, no notes/audio, paid-owner consent, lock/stale/tamper rejection, single-use approval, quota/refund, unchanged source DB. No real API call.');
