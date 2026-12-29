import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {resolve,sep} from 'node:path';
import {studio} from '../server/main.ts';
import {freeEngine,openai} from '../server/provider.ts';
import {beatInstructions} from '../server/beat-protocol.ts';
import {beatContext,beatSchema} from '../src/core/beat.ts';
import {beatTone} from '../src/core/beat-sounds.ts';
import {externalBeatConsent,externalFreeConsent,externalNotesConsent,freeEngines,paidConsent,qwenModels} from '../src/mix-plan.mjs';
import {owner,fixture,blueprint} from './ai-fixture.mjs';
import {project} from './project.mjs';

const groq='groq/openai/gpt-oss-120b',router='openrouter/free',gemini='gemini/gemini-3.5-flash-lite',gpt='gpt-6.3-astra';
assert.equal(externalBeatConsent,'external-free-beat-v2');
const part=(role,n)=>({role,tone:beatTone(role,'drill'),sections:['verse','hook'],verse:[[0,n,4,100]],hook:[[0,n,4,120],[32,n,8,90]],fill:[[0,n,2,100]],bridge:'sparse'});
const answers=[[part('drums',36),part('percussion',42)],[part('bass',38),part('chords',62)],[part('lead',74),part('atmosphere',62)]];

let sent=[],answer={parts:answers[0]},mode='ok',during;
const text=()=>typeof answer==='string'?answer:JSON.stringify(answer);
async function send(url,o){
  const body=JSON.parse(o.body);sent.push({url,body,raw:o.body});
  if(mode==='timeout')return new Promise(()=>{});
  if(mode==='error')return Response.json({error:'PRIVATE ERROR'},{status:500});
  if(mode==='busy')return Response.json({error:{message:'PRIVATE'}},{status:429});
  await during?.();
  if(url.includes('generativelanguage'))return Response.json({modelVersion:'gemini-3.5-flash-lite',
    candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:text()}]}}]});
  return Response.json({model:url.includes('groq')?body.model:'google/gemma-4-31b-it:free',usage:{cost:0,is_byok:false},
    choices:[{finish_reason:'stop',message:{role:'assistant',content:text()}}]});
}
// Wikipedia is a fake too.
let looked=[],wikiDown=false;
async function lookup(url,o){
  looked.push({url:String(url),headers:JSON.stringify(o.headers)});
  if(wikiDown)throw Error('PRIVATE ERROR');
  return Response.json({query:{pages:[{title:'Travis Scott',extract:'Travis Scott is an American rapper. His sound is dark, with heavy 808 bass and atmospheric synths.'}]}});
}
const root=resolve('tests'),dir=mkdtempSync(resolve(root,'ai-beat-'));assert.ok(resolve(dir).startsWith(root+sep));
const configs={
  free:{STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'free',STUDIO_FREE_ACCESS:'verified-google',STUDIO_FREE_GLOBAL_DAILY_LIMIT:'100',
    STUDIO_OPENROUTER_API_KEY:'fake-router-only',STUDIO_GROQ_API_KEY:'fake-groq-only',STUDIO_GEMINI_API_KEY:'fake-gemini-only',
    STUDIO_GROQ_FREE_PLAN_CONFIRMED:'1',STUDIO_GEMINI_UNBILLED_CONFIRMED:'1'},
  paid:{STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',STUDIO_OPENAI_PAID:'1',STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:gpt},
};
let app,origin,credit,now=Date.now();
async function start(kind,name=kind){
  await stop();
  const env=configs[kind],file=resolve(dir,name+'.sqlite');
  app=studio({file,env,lookup,daily:8,clock:()=>now,timeout:250,provider:(kind==='free'?freeEngine:openai)(env,send)});
  app.listen(0,'127.0.0.1');await once(app,'listening');origin='http://127.0.0.1:'+app.address().port;
  credit=()=>{const db=new DatabaseSync(file);db.exec('UPDATE users SET spent=0');db.close();};
  return {file,cookie:fixture(file)};
}
async function stop(){if(app?.listening){app.close();app.closeAllConnections();await once(app,'close');}}
async function call(path,body,status=200,cookie='',headers={}){
  const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
    headers:{origin,cookie,'content-type':'application/json',...headers},body:JSON.stringify(body)});
  const x=await r.json();
  assert.equal(r.status,status,path+' '+JSON.stringify(x).slice(0,300));
  assert.ok(!/fake-|PRIVATE ERROR/.test(JSON.stringify(x)));
  return x;
}
try {
  let {file,cookie}=await start('free');
  const other=fixture(file,'member@studio.invalid');
  const song={...structuredClone(project),name:'PRIVATE PROJECT'};
  await call('projects',{project:song},200,cookie);
  const beat=(step,extra={})=>({plan:blueprint,step,written:answers.slice(0,step).flat(),facts:step?'Dark sound.':'',...extra});
  const input=(step=0,extra={})=>({prompt:'біт у стилі Travis Scott',model:groq,consent:externalBeatConsent,request:randomUUID(),beat:beat(step),...extra});
  const left=async(who=cookie)=>(await call('me',undefined,200,who)).quota.remaining;
  assert.deepEqual(freeEngines.flatMap(e=>e.models).filter(m=>!m.tasks.includes('beat')).map(m=>m.id),[...qwenModels],'free models of the internet only');

  // Refused before anything is sent and before a credit is taken.
  await call('beat',input(),401);
  await call('beat',input(),403,cookie,{origin:'https://evil.invalid'});
  for(const bad of [{consent:externalFreeConsent},{consent:externalNotesConsent},{consent:externalBeatConsent+'-talk'},{consent:true},{consent:undefined},
    {beat:undefined},{beat:null},{beat:beat(3)},{beat:beat(1,{written:answers[1]})},{beat:beat(0,{plan:{...blueprint,tempo:20}})},{beat:beat(0,{project:song})},
    {id:randomUUID()},{context:{target:{track:1}}},{model:gpt},{model:qwenModels[1]},{model:qwenModels[1],consent:true},{request:'x'},
    {prompt:''},{prompt:'x'.repeat(401)},{prompt:'see https://evil.invalid'}])
    await call('beat',input(0,bad),400,cookie);
  await call('beat',input(0,{pad:'x'.repeat(18500)}),413,cookie);
  await call('beat/approve',{},404,cookie);
  assert.deepEqual([sent.length,await left()],[0,8]);

  // Three requests, a credit for each. A later one has the notes of the earlier ones and nothing of any project.
  for(const step of [0,1,2]){
    answer={parts:answers[step]};
    assert.deepEqual(await call('beat',input(step),200,cookie),{model:groq,parts:answers[step]});
    const {body,raw}=sent[step];
    assert.deepEqual(JSON.parse(body.messages[1].content),{prompt:'біт у стилі Travis Scott',metadata:JSON.parse(JSON.stringify(beatContext(beat(step))))});
    assert.deepEqual([body.messages[0].content,body.max_completion_tokens,body.reasoning_effort,body.response_format.json_schema.name,body.tools],
      [beatInstructions,4096,step?'medium':'low','studio_beat',undefined]);
    assert.deepEqual(body.response_format.json_schema.schema,JSON.parse(JSON.stringify(beatSchema)));
    assert.ok(!raw.includes('PRIVATE')&&!raw.includes('@studio.invalid'));
  }
  assert.equal(await left(),5);
  assert.equal(await left(other),8,'another account keeps its credits');
  assert.equal((await call('projects',undefined,200,cookie)).length,1,'the server saves no project by itself');
  // A step once more when the beat is ready, with the largest body.
  const wide=role=>({role,tone:beatTone(role,'drill'),sections:['intro','verse','hook','bridge','outro'],bridge:'down',fill:Array.from({length:32},(_,i)=>[i%16,{bass:21,chords:60,lead:60,atmosphere:60}[role]+Math.floor(i/16),1,110]),...Object.fromEntries(['verse','hook'].map(k=>
    [k,Array.from({length:96},(_,i)=>[i%32+10,{bass:21,chords:60,lead:60,atmosphere:60}[role]+Math.floor(i/32),10,100+i%20])]))});
  answer={parts:answers[0]};now+=61000;
  const again=input(0,{beat:beat(0,{written:['bass','chords','lead','atmosphere'].map(wide)})});
  assert.ok(JSON.stringify(again).length>4096&&JSON.stringify(again).length<18432-700,String(JSON.stringify(again).length));
  await call('beat',again,200,cookie);
  await call('beat',again,409,cookie);
  // The other free services.
  await call('beat',input(0,{model:gemini}),200,cookie);
  await call('beat',input(0,{model:router}),200,cookie);

  // Bad answers and errors give the credit back.
  credit();const balance=await left();
  for(const bad of ['not json',{parts:[]},{parts:answers[1]},{parts:answers[0].slice(0,1)},{options:[]},{parts:answers[0],x:1},
    JSON.stringify({parts:answers[0]}).padEnd(16385)]){
    answer=bad;now+=20000;
    await call('beat',input(),502,cookie);
    assert.equal(await left(),balance);
  }
  // Small slips do not cost the answer.
  answer={parts:[...answers[0]].reverse().map(p=>({...p,sections:[...p.sections,'drop'],verse:[...p.verse,[99,36,1,90]]}))};now+=61000;
  assert.deepEqual((await call('beat',input(),200,cookie)).parts,answers[0]);
  answer={parts:answers[0]};credit();
  mode='busy';assert.match((await call('beat',input(),429,cookie)).error,/зачекати/);
  mode='error';await call('beat',input(),502,cookie);
  mode='timeout';await call('beat',input(),504,cookie);
  mode='ok';assert.equal(await left(),balance);
  // The session ends while the model works.
  now+=61000;during=async()=>{during=null;await call('logout',{},200,cookie);};
  await call('beat',input(),401,cookie);

  // Facts about the artist: only the name leaves, no credit, own consent, sign-in.
  ({cookie}=await start('free','facts'));sent=[];
  const wish=(extra={})=>({name:'Travis Scott',consent:externalBeatConsent,...extra});
  await call('reference',wish(),401);
  await call('reference',wish(),403,cookie,{origin:'https://evil.invalid'});
  for(const bad of [{consent:externalFreeConsent},{consent:true},{name:''},{name:'see https://evil.invalid'},{name:5},{project:1}])await call('reference',wish(bad),400,cookie);
  assert.equal(looked.length,0);
  assert.deepEqual(await call('reference',wish(),200,cookie),{found:{title:'Travis Scott',text:'His sound is dark, with heavy 808 bass and atmospheric synths.'}});
  assert.ok(looked.length===1&&!/studio\.invalid|cookie|PRIVATE/i.test(looked[0].url+looked[0].headers));
  wikiDown=true;await call('reference',wish({name:'Metro Boomin'}),502,cookie);
  assert.deepEqual([await left(cookie),sent.length],[8,0]);
  // The plan brings the name of the article, but approval sees only the plan.
  const row=await call('projects',{project:song},200,cookie);
  const planning=async named=>{answer={...blueprint,...(named===undefined?{}:{article:named})};now+=61000;
    return call('blueprint',{id:row.id,version:row.version,model:groq,prompt:'біт у стилі Тревіс Скотт',consent:externalFreeConsent,request:randomUUID()},200,cookie);};
  const planned=await planning('Travis Scott');
  assert.deepEqual([planned.plan,planned.article],[blueprint,'Travis Scott']);
  await call('blueprint/approve',{id:row.id,version:row.version,token:planned.token,plan:planned.plan},200,cookie);
  for(const named of ['',undefined,'https://evil.invalid',7])assert.equal((await planning(named)).article,undefined);

  // Paid GPT does not have this task, with any consent.
  ({cookie}=await start('paid'));sent=[];
  await call('reference',wish(),403,cookie);
  for(const consent of [externalBeatConsent,paidConsent,paidConsent+'-beat'])await call('beat',input(0,{model:gpt,consent}),403,cookie);
  assert.equal(sent.length,0);
  console.log('PASS beat API: three requests from free engines, own consent, no project data, no paid model, refunds, two accounts. All providers are fakes.');
} finally {
  await stop();rmSync(dir,{recursive:true,force:true});
}
