import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {assistant} from '../server/ai.mjs';
import { openai } from '../server/provider.mjs';
import {validateActions,actionSnapshot} from '../server/action-protocol.ts';
import {paidConsent} from '../src/mix-plan.mjs';
import {project} from './project.mjs';
import {owner} from './ai-fixture.mjs';

const model='gpt-6.3-astra';
const env={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',
  STUDIO_OPENAI_PAID:'1',STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:model};
const user={id:1,email:owner,google:owner}, x=structuredClone(project), id=randomUUID();
x.tracks[0].lock=false;
const valid={actions:[{op:'mix',track:1,field:'gain',value:65}]};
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
assert.deepEqual(payload.tools,[]);
assert.equal(payload.store,false);
assert.ok(!JSON.stringify(actionSnapshot(x)).includes('"notes"'));
const approve=(path='/api/actions/approve',p=plan)=>ai.route(path,{id,version:1,token,plan:p},()=>user,'session');
await assert.rejects(approve('/api/mix/approve'),{status:409});
await assert.rejects(approve('/api/actions/approve',{actions:[{op:'mix',track:1,field:'gain',value:0}]}),{status:409});
assert.deepEqual(await approve(),{plan});
await assert.rejects(approve(),{status:409});
assert.equal(db.prepare('SELECT spent FROM users').get().spent,1);
assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM projects').get().data),x);
response={actions:[{op:'bogus'}]};now+=61000;
await assert.rejects(call(),{status:502});
assert.equal(db.prepare('SELECT spent FROM users').get().spent,1);
const locked=structuredClone(x);locked.tracks[0].lock=true;
assert.throws(()=>validateActions(valid,locked));
assert.throws(()=>validateActions({actions:[{op:'tempo',value:100}]},locked));
assert.throws(()=>validateActions({actions:[{op:'mix',track:1,field:'gain',value:136}]},x));
assert.throws(()=>validateActions({actions:[{op:'clip',action:'copy',track:1,bar:1,to:512}]},x));
const snapshot=actionSnapshot(locked);
assert.equal(snapshot.lockedCount,1);
assert.deepEqual(snapshot.tracks.map(t=>t.index),[2,3,4,5,6,7]);
assert.deepEqual(Object.keys(snapshot.tracks[0]).sort(),['events','gain','index','instrument','kind','mute','pan','solo']);

const master={op:'mix',track:'master',field:'gain',value:135};
const grid={op:'quantize',track:1,from:1,to:4,grid:0.5};
const batch={actions:Array(12).fill(master)};
assert.equal(validateActions(batch,x),batch);
assert.doesNotThrow(()=>validateActions({actions:[grid,master]},x));
for(const bad of [
  null, {actions:[]}, {actions:[...batch.actions,master]},
  {actions:[{...master,field:'pan',value:0}]},
  {actions:[{...grid,extra:true}]}, {actions:[{...grid,grid:0.25}]},
  {actions:[{op:'mix',track:1,field:'mute',value:1}]},
]) assert.throws(()=>validateActions(bad,x),/Invalid action structure/);
for(const range of [{from:3,to:2},{from:1,to:5}])
  assert.throws(()=>validateActions({actions:[{...grid,...range}]},x),/Invalid bar range/);
const audio=structuredClone(x);
audio.tracks[0].inst='audio';
assert.throws(()=>validateActions({actions:[grid]},audio),/Not a MIDI track/);
const almostFull={...x,tracks:Array(79).fill(x.tracks[0])};
const add={op:'track',inst:'synth',name:'Synth'};
assert.doesNotThrow(()=>validateActions({actions:[add]},almostFull));
assert.throws(()=>validateActions({actions:[add,add]},almostFull),/Track limit/);
const disabled=assistant({db,clock:()=>now,daily:8,env:{...env,STUDIO_OPENAI_PAID:'0'},provider:null});
await assert.rejects(disabled.route('/api/actions',{id,version:1,model,prompt:'lower first channel',request:randomUUID(),consent:paidConsent},()=>user,'session'),{status:403});
db.close();
console.log('PASS actions: strict structured commands, no notes/audio, paid-owner consent, lock/stale/tamper rejection, single-use approval, quota/refund, unchanged source DB. No real API call.');
