import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {studio} from '../server/main.ts';
import {freeEngine,ollama,openai} from '../server/provider.ts';

import {partInstructions} from '../server/part-protocol.ts';
import {partContext,partSchema} from '../src/core/part-options.ts';
import {externalFreeConsent,externalNotesConsent,paidConsent,paidNotesConsent,qwenModels} from '../src/mix-plan.mjs';
import {owner,fixture,plan as mixPlan} from './ai-fixture.mjs';
import {DatabaseSync} from 'node:sqlite';
import {project} from './project.mjs';

const groq='groq/openai/gpt-oss-20b',router='openrouter/free',gemini='gemini/gemini-3.5-flash-lite',gpt='gpt-6.3-astra';
assert.deepEqual([externalNotesConsent,paidNotesConsent],['external-free-notes-v1','openai-paid-v1-notes']);
const good={options:[
  {feel:'simple',notes:[[0,33,8,100],[16,36,8,96]]},
  {feel:'groovy',notes:[[0,33,3,104],[6,33,2,80],[16,36,3,100],[26,31,4,84]]},
  {feel:'busy',notes:[[0,33,2,104],[4,45,2,90],[8,40,2,96],[16,36,2,100],[20,48,2,88]]},
]};
// Larger than the answer and the request body of the other tasks.
const wide={options:good.options.map((o,k)=>({feel:o.feel,notes:Array.from({length:96},(_,i)=>[i%32,24+k+Math.floor(i/32)*2,1,100+i%20])}))};
const song=structuredClone(project);
Object.assign(song,{name:'PRIVATE PROJECT',lyrics:{0:'PRIVATE LYRICS'},memo:'PRIVATE MEMO',
  assets:[{id:'uprivate1',cat:'PRIVATE CAT',name:'PRIVATE SAMPLE',n:60,bpm:0,audio:'UFJJVkFU'}]});
song.sections[0].title='PRIVATE TITLE';
song.tracks.forEach(t=>t.name='PRIVATE TRACK');
Object.assign(song.tracks[0],{inst:'drum',map:{36:'uprivate1'},notes:[{n:36,s:0,d:1,v:.8}]});
song.tracks[2].notes=[{n:60,s:0,d:8,v:.5},{n:64,s:0,d:8,v:.5}];
song.tracks[2].takes=[{n:61,s:0,d:8,v:.5}];
Object.assign(song.tracks[3],{lock:true,notes:[{n:99,s:0,d:8,v:.5}]});
Object.assign(song.tracks[6],{inst:'audio',notes:[{n:60,s:0,d:8,v:.5,src:'uprivate1'}]});
const part={track:2,role:'bass',from:1,to:2,mode:'add'};

let sent=[],answer=good,mode='ok',during;
const text=()=>typeof answer==='string'?answer:JSON.stringify(answer);
async function send(url,o){
  const body=JSON.parse(o.body);sent.push({url,body,raw:o.body});
  if(mode==='timeout')return new Promise(()=>{});
  if(mode==='error')return Response.json({error:'PRIVATE ERROR'},{status:500});
  if(mode==='slip')return Response.json({error:{message:'x',code:'json_validate_failed',failed_generation:text()}},{status:400});
  if(mode==='busy')return Response.json({error:{message:'PRIVATE'}},{status:429});
  await during?.();
  if(url.includes('openai.com'))return Response.json({status:'completed',model:body.model,output:[{type:'message',role:'assistant',
    status:'completed',content:[{type:'output_text',text:text()}]}]});
  if(url.includes('generativelanguage'))return Response.json({modelVersion:'gemini-3.5-flash-lite',
    candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:text()}]}}]});
  return Response.json({model:url.includes('groq')?body.model:'google/gemma-4-31b-it:free',usage:{cost:0,is_byok:false},
    choices:[{finish_reason:'stop',message:{role:'assistant',content:text()}}]});
}
let localLast;
const stub=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  if(req.url==='/api/tags')return res.end(JSON.stringify({models:qwenModels.map(name=>({name}))}));
  localLast=JSON.parse(Buffer.concat(chunks));
  res.end(JSON.stringify({model:localLast.model,done:true,done_reason:'stop',message:{role:'assistant',content:text()}}));
});
stub.listen(0,'127.0.0.1');await once(stub,'listening');
const root=resolve('tests'),dir=mkdtempSync(resolve(root,'ai-parts-'));assert.ok(resolve(dir).startsWith(root+sep));
const access={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PORT:String(stub.address().port)};
const configs={
  free:{...access,STUDIO_AI_PROVIDER:'free',STUDIO_FREE_ACCESS:'verified-google',STUDIO_FREE_GLOBAL_DAILY_LIMIT:'100',
    STUDIO_OPENROUTER_API_KEY:'fake-router-only',STUDIO_GROQ_API_KEY:'fake-groq-only',STUDIO_GEMINI_API_KEY:'fake-gemini-only',
    STUDIO_GROQ_FREE_PLAN_CONFIRMED:'1',STUDIO_GEMINI_UNBILLED_CONFIRMED:'1'},
  paid:{...access,STUDIO_AI_PROVIDER:'openai',STUDIO_OPENAI_PAID:'1',STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:gpt},
  local:{...access,STUDIO_AI_PROVIDER:'ollama'},
};
const providers={free:env=>freeEngine(env,send),paid:env=>openai(env,send),local:ollama};
let app,origin,credit,now=Date.now();
async function start(kind){
  await stop();
  const env=configs[kind],file=resolve(dir,kind+'.sqlite');
  app=studio({file,env,daily:8,clock:()=>now,timeout:250,provider:providers[kind](env)});
  app.listen(0,'127.0.0.1');await once(app,'listening');origin='http://127.0.0.1:'+app.address().port;
  credit=()=>{const db=new DatabaseSync(file);db.exec('UPDATE users SET spent=0');db.close();};
  const cookie=fixture(file),row=await call('projects',{project:song},200,cookie);
  return {file,cookie,row};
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
  let {file,cookie,row}=await start('free');
  const other=fixture(file,'member@studio.invalid');
  const input=(extra={})=>({id:row.id,version:row.version,prompt:'спокійний бас під бочку',model:groq,consent:externalNotesConsent,request:randomUUID(),part,...extra});
  const approve=(x,extra={})=>({id:row.id,version:row.version,token:x.token,plan:x.plan,...extra});
  const left=async(who=cookie)=>(await call('me',undefined,200,who)).quota.remaining;
  const info=(await call('me',undefined,200,cookie)).ai.modelInfo;
  assert.deepEqual(info.filter(m=>!m.tasks.includes('parts')).map(m=>m.id),[qwenModels[0]]);

  // Refused before anything is sent and before a credit is taken.
  await call('parts',input(),401);
  await call('parts/approve',{},401);
  await call('parts',input(),403,cookie,{origin:'https://evil.invalid'});
  await call('parts',input(),404,other);
  await call('parts',input({id:randomUUID()}),404,cookie);
  await call('parts',input({version:9}),409,cookie);
  for(const bad of [{consent:externalFreeConsent},{consent:true},{consent:paidNotesConsent},{consent:undefined},
    {part:undefined},{part:null},{part:{...part,track:9}},{part:{...part,to:5}},{part:{...part,role:'drums'}},{part:{...part,mode:'replace'}},
    {part:{...part,url:'x'}},{part:{...part,track:4,role:'lead'}},{part:{...part,track:3,role:'chords'}},{part:{...part,track:7}},
    {metadata:{}},{model:'gpt-6.3-astra'},{model:qwenModels[0],consent:true},{model:qwenModels[1]},{request:'x'},
    {prompt:''},{prompt:'x'.repeat(401)},{prompt:'see https://evil.invalid'}])
    await call('parts',input(bad),400,cookie);
  assert.match((await call('parts',input({part:{...part,track:4,role:'lead'}}),400,cookie)).error,/розблоковану/);
  // Consent to notes is not consent to other tasks, and their requests have no part.
  const {part:_,...plain}=input();
  await call('mix',plain,400,cookie);
  await call('actions',plain,400,cookie);
  await call('mix',input({consent:externalFreeConsent}),400,cookie);
  await call('parts',{...plain,pad:'x'.repeat(5000)},413,cookie);
  assert.deepEqual([sent.length,await left()],[0,8]);

  // Success. The provider gets the prompt and the numbers of the unlocked tracks, nothing else.
  const first=await call('parts',input(),200,cookie);
  assert.deepEqual([first.plan,first.model,await left()],[good,groq,7]);
  assert.equal(typeof first.token,'string');
  const {body,raw}=sent[0];
  assert.deepEqual([body.max_completion_tokens,body.response_format.json_schema.name,body.response_format.json_schema.strict,body.tools],
    [4096,'studio_parts',true,undefined]);
  assert.deepEqual(body.response_format.json_schema.schema,JSON.parse(JSON.stringify(partSchema)));
  assert.equal(body.messages[0].content,partInstructions);
  assert.equal(body.reasoning_effort,'medium');
  assert.deepEqual(JSON.parse(body.messages[1].content),{prompt:'спокійний бас під бочку',metadata:partContext(song,part)});
  assert.deepEqual(partContext(song,part).tracks.map(t=>t.index),[1,3,5,6]);
  assert.ok(!raw.includes('PRIVATE')&&!raw.includes('uprivate1')&&!raw.includes('@studio.invalid')&&!raw.includes(row.id)&&!raw.includes('[0,99,'));
  // The free Groq plan has 8000 tokens a minute. The longest context is about 2200 of them, see tests/part-options.mjs.
  assert.ok(partInstructions.length<4000,String(partInstructions.length));

  // The token belongs to the session, the project, the task and the plan, and works once.
  await call('parts/approve',approve(first),409,other);
  await call('parts/approve',approve(first,{version:2}),409,cookie);
  await call('parts/approve',approve(first,{token:randomUUID()}),409,cookie);
  await call('parts/approve',approve(first,{part}),400,cookie);
  await call('actions/approve',approve(first),409,cookie);
  await call('mix/approve',approve(first),409,cookie);
  const tampered=structuredClone(first.plan);tampered.options[0].notes[0][1]=34;
  await call('parts/approve',approve(first,{plan:tampered}),409,cookie);
  assert.deepEqual(await call('parts/approve',approve(first),200,cookie),{plan:good});
  await call('parts/approve',approve(first),409,cookie);
  // A token of another task does not open this one.
  answer=mixPlan;
  const mix=await call('mix',{...plain,request:randomUUID(),consent:externalFreeConsent},200,cookie);
  assert.equal(sent.at(-1).body.max_completion_tokens,1536);
  await call('parts/approve',approve(mix),409,cookie);
  answer=JSON.stringify({edits:mixPlan.edits}).padEnd(4097);
  await call('mix',{...plain,request:randomUUID(),consent:externalFreeConsent},502,cookie);
  // An answer of three full options passes, also for approval.
  now+=61000;answer=JSON.stringify(wide,null,1);
  assert.ok(JSON.stringify(wide).length>4000&&answer.length>4096&&answer.length<16384,String(JSON.stringify(wide).length));
  const long=await call('parts',input({model:gemini}),200,cookie);
  assert.equal(sent.at(-1).body.generationConfig.maxOutputTokens,4096);
  await call('parts/approve',approve(long),200,cookie);
  await call('parts/approve',{...approve(long),pad:'x'.repeat(18000)},413,cookie);
  answer=good;
  await call('parts',input({model:router}),200,cookie);
  assert.equal(sent.at(-1).body.max_tokens,4096);

  // Bad answers and errors give the credit back.
  now+=61000;const balance=await left();
  const change=fn=>{const x=structuredClone(good);fn(x);return x;};
  for(const bad of ['not json',mixPlan,{options:[]},{options:'x'},change(x=>x.options.forEach(o=>o.notes=[[32,33,1,90]])),
    change(x=>x.options.forEach(o=>o.notes=[[0,33,1]])),change(x=>x.options[0].text='x'),change(x=>x.url='x'),
    JSON.stringify(good).padEnd(16385)]){
    answer=bad;now+=20000;
    await call('parts',input(),502,cookie);
    assert.equal(await left(),balance);
  }
  // Small slips do not cost the answer: a high note moves by octaves, a note after the end goes, a copy goes.
  now+=61000;
  answer=change(x=>{x.options[0].notes[0][1]=81;x.options[0].notes.push([32,33,1,90]);x.options[1]={...x.options[0],feel:'calm'};});
  const repaired=await call('parts',input(),200,cookie);
  assert.deepEqual([repaired.plan.options.length,repaired.plan.options[0].notes[0][1],repaired.plan.options[0].notes.length],
    [2,57,good.options[0].notes.length]);
  await call('parts/approve',approve(repaired),200,cookie);
  // Groq says that the model slipped in the schema, and sends what it wrote.
  mode='slip';answer=change(x=>x.options[0].notes[0][3]=String(x.options[0].notes[0][3]));
  assert.deepEqual((await call('parts',input(),200,cookie)).plan,good);
  answer='{"options":[';now+=61000;const slips=await left();await call('parts',input(),502,cookie);
  mode='busy';assert.match((await call('parts',input(),429,cookie)).error,/зачекати/);
  assert.equal(await left(),slips);
  mode='ok';credit();
  const balance2=await left();
  answer=good;now+=61000;
  mode='error';await call('parts',input(),502,cookie);
  mode='timeout';await call('parts',input(),504,cookie);
  mode='ok';assert.equal(await left(),balance2);
  const twice=input();await call('parts',twice,200,cookie);await call('parts',twice,409,cookie);
  assert.equal(await left(),balance2-1);

  // The project changes while the model works, and after its answer.
  now+=61000;
  const save=async change=>{
    change(song);
    const r=await fetch(origin+'/api/projects/'+row.id,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
      body:JSON.stringify({version:row.version,project:song})});
    assert.equal(r.status,200);row=await r.json();
  };
  const asked=await call('parts',input(),200,cookie);
  await save(x=>x.tracks[1].lock=true);
  await call('parts/approve',approve(asked),409,cookie);
  await call('parts/approve',approve(asked,{version:row.version}),409,cookie);
  await call('parts',input(),400,cookie);
  await save(x=>x.tracks[1].lock=false);
  const credits=await left();
  during=async()=>{during=null;await save(()=>{});};
  await call('parts',input(),409,cookie);
  assert.equal(await left(),credits);
  // The session ends while the model works.
  during=async()=>{during=null;await call('logout',{},200,cookie);};
  await call('parts',input(),401,cookie);

  // Paid GPT has its own consent to notes.
  ({cookie,row}=await start('paid'));sent=[];answer=good;now+=61000;
  for(const consent of [paidConsent,externalNotesConsent,true])await call('parts',input({model:gpt,consent}),400,cookie);
  await call('mix',{...plain,id:row.id,version:row.version,model:gpt,consent:paidNotesConsent},400,cookie);
  assert.equal(sent.length,0);
  const bought=await call('parts',input({model:gpt,consent:paidNotesConsent}),200,cookie);
  await call('parts/approve',approve(bought),200,cookie);
  const payload=sent[0].body;
  assert.deepEqual([payload.max_output_tokens,payload.text.format.name,payload.instructions,payload.store,payload.tools],
    [4096,'studio_parts',partInstructions,false,[]]);
  assert.ok(!sent[0].raw.includes('PRIVATE'));

  // A local model keeps the ordinary consent. Its context must hold the notes and the answer.
  ({cookie,row}=await start('local'));now+=61000;
  await call('parts',input({model:qwenModels[0],consent:true}),400,cookie);
  await call('parts',input({model:qwenModels[1]}),400,cookie);
  const home=await call('parts',input({model:qwenModels[1],consent:true}),200,cookie);
  assert.deepEqual(home.plan,good);
  assert.deepEqual([localLast.options.num_predict,localLast.options.num_ctx],[4096,8192]);
  assert.deepEqual(localLast.format,JSON.parse(JSON.stringify(partSchema)));
  assert.ok(!JSON.stringify(localLast).includes('PRIVATE'));
  console.log('PASS parts API: three options from free, paid and local engines, consent to notes, private context, bound single-use token, refunds. All providers are fakes.');
} finally {
  await stop();stub.close();rmSync(dir,{recursive:true,force:true});
}
