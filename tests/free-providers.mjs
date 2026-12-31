import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {studio} from '../server/main.ts';
import {freeEngine,configuredProvider} from '../server/provider.ts';
import {freePolicy,verifiedFreeUser,freeModelInfo} from '../server/free-providers.ts';
import {qwenModels,externalFreeConsent} from '../src/mix-plan.mjs';
import {owner,fixture,plan,blueprint} from './ai-fixture.mjs';
import {project} from './project.mjs';

const [qwenSmall,qwenLarge]=qwenModels, router='openrouter/free',
  groq20='groq/openai/gpt-oss-20b',groq120='groq/openai/gpt-oss-120b',gemini='gemini/gemini-3.5-flash-lite';
const actionPlan={actions:[{op:'mix',track:1,field:'gain',value:65}],skipped:[]};
const payloadResult=schema=>schema.properties.actions?actionPlan:schema.properties.genre?blueprint:plan;
const base={STUDIO_AI_PROVIDER:'free',STUDIO_AI_OWNER_EMAIL:owner};
assert.equal(freePolicy(base).mode,'owner');assert.equal(freePolicy(base).limit,100);
assert.ok(verifiedFreeUser(freePolicy(base),{email:owner,google:owner}));
assert.ok(!verifiedFreeUser(freePolicy(base),{email:owner,google:null}));
for(const env of [
  {...base,STUDIO_FREE_ACCESS:'verified-google'}, {...base,STUDIO_FREE_ACCESS:'any'},
  {...base,STUDIO_FREE_GLOBAL_DAILY_LIMIT:'0'}, {...base,STUDIO_FREE_GLOBAL_DAILY_LIMIT:'1001'},
  {...base,STUDIO_FREE_OPENROUTER_DAILY_LIMIT:'51'}, {...base,STUDIO_FREE_GROQ_DAILY_LIMIT:'101'},
  {...base,STUDIO_FREE_GEMINI_DAILY_LIMIT:'0'}, {...base,STUDIO_FREE_DISABLED:'1'},
  {...base,STUDIO_FREE_DISABLED:'true'}, {...base,STUDIO_AI_OWNER_EMAIL:undefined},
  {...base,STUDIO_HTTPS_ORIGIN:'https://music.example.org'}
]) {
  assert.equal(freePolicy(env),null);
  assert.equal(configuredProvider(env),null);
}
assert.equal(configuredProvider({...base,STUDIO_AI_PROVIDER:'opencode'}),null);
let tags=0,chats=0,localLast;
const stub=createServer(async(req,res)=>{
  assert.equal(req.headers.authorization,undefined);assert.equal(req.headers['x-goog-api-key'],undefined);
  const chunks=[];for await(const c of req)chunks.push(c);
  if(req.url==='/api/tags'){
    tags++;
    return res.end(JSON.stringify({models:[{name:qwenSmall},{name:qwenLarge},{name:'qwen3:4b'},
      {name:'cloud:latest',remote_model:'cloud',remote_host:'cloud.invalid'}]}));
  }
  assert.equal(req.url,'/api/chat');assert.equal(req.method,'POST');
  chats++;
  localLast=JSON.parse(Buffer.concat(chunks));
  assert.ok(qwenModels.includes(localLast.model));assert.equal(localLast.stream,false);
  assert.ok(localLast.format.properties&&!localLast.tools);
  assert.ok(!JSON.stringify(localLast.messages).includes('PRIVATE'));
  res.end(JSON.stringify({model:localLast.model,done:true,done_reason:'stop',
    message:{role:'assistant',content:JSON.stringify(payloadResult(localLast.format))}}));
});
stub.listen(0,'127.0.0.1');await once(stub,'listening');
const config={...base,STUDIO_AI_PORT:String(stub.address().port),STUDIO_FREE_ACCESS:'verified-google',
  STUDIO_FREE_GLOBAL_DAILY_LIMIT:'6',STUDIO_FREE_OLLAMA_DAILY_LIMIT:'1',
  STUDIO_FREE_OPENROUTER_DAILY_LIMIT:'2',STUDIO_FREE_GROQ_DAILY_LIMIT:'2',STUDIO_FREE_GEMINI_DAILY_LIMIT:'2',
  STUDIO_OPENROUTER_API_KEY:'fake-router-only',STUDIO_GROQ_API_KEY:'fake-groq-only',STUDIO_GEMINI_API_KEY:'fake-gemini-only',
  STUDIO_GROQ_FREE_PLAN_CONFIRMED:'1',STUDIO_GEMINI_UNBILLED_CONFIRMED:'1'};
let calls=[],mode='ok';
async function fakeSend(url,o) {
  calls.push({url,body:JSON.parse(o.body),signal:o.signal});
  assert.equal(o.method,'POST');assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');assert.equal(o.cache,'no-store');
  assert.equal(o.headers.Cookie,undefined);assert.equal(o.headers['X-Studio-User'],undefined);
  assert.ok(!o.body.includes('PRIVATE')&&!o.body.includes('@studio.invalid'));
  const b=JSON.parse(o.body);let native,schema,body;
  if(url==='https://openrouter.ai/api/v1/chat/completions'){
    assert.equal(o.headers.Authorization,'Bearer fake-router-only');
    assert.ok(['openrouter/free','z-ai/glm-5.3:free','nvidia/nemotron-3.5-super-vl:free'].includes(b.model));assert.equal(b.models,undefined);assert.equal(b.stream,false);
    assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0,image:0});
    assert.equal(b.provider.allow_fallbacks,false);assert.equal(b.provider.require_parameters,true);
    assert.equal(b.provider.data_collection,'deny');assert.equal(b.tools,undefined);assert.equal(b.plugins,undefined);
    assert.equal(b.response_format.json_schema.strict,true);
    schema=b.response_format.json_schema.schema;native=b.model==='openrouter/free'?'google/gemma-4-31b-it:free':b.model;
    body={model:native,usage:{cost:0,is_byok:false,cost_details:{upstream_inference_cost:0}},
      choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(payloadResult(schema))}}]};
    if(mode==='cost')body.usage.cost=.01;
    if(mode==='null-response')body=null;
    if(mode==='absent-cost')delete body.usage;
    if(mode==='byok')body.usage.is_byok=true;
    if(mode==='paid-model')body.model='vendor/paid';
    if(mode==='tools')body.choices[0].message.tool_calls=[{}];
  } else if(url==='https://api.groq.com/openai/v1/chat/completions'){
    assert.equal(o.headers.Authorization,'Bearer fake-groq-only');
    assert.ok(['openai/gpt-oss-20b','openai/gpt-oss-120b'].includes(b.model));
    assert.equal(b.max_completion_tokens,1536);assert.equal(b.stream,false);
    assert.equal(b.reasoning_effort,'low');assert.equal(b.tools,undefined);
    assert.equal(b.response_format.json_schema.strict,true);
    schema=b.response_format.json_schema.schema;
    body={model:b.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(payloadResult(schema))}}]};
    if(mode==='wrong')body.model='paid/other';
    if(mode==='tools')body.choices[0].message.executed_tools=[{}];
  }else if(url==='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'){
    assert.equal(o.headers['x-goog-api-key'],'fake-gemini-only');assert.equal(o.headers.Authorization,undefined);
    assert.deepEqual(b.tools,[]);assert.ok(b.systemInstruction.parts[0].text);assert.equal(b.contents.length,1);
    assert.equal(b.generationConfig.maxOutputTokens,1536);
    assert.equal(b.generationConfig.responseMimeType,'application/json');
    assert.equal(b.cachedContent,undefined);
    schema=b.generationConfig.responseJsonSchema;
    body={modelVersion:'gemini-3.5-flash-lite',candidates:[{finishReason:'STOP',content:{role:'model',
      parts:[{text:JSON.stringify(payloadResult(schema))}]}}]};
    if(mode==='tools')body.candidates[0].groundingMetadata={};
    if(mode==='wrong')body.modelVersion='gemini-pro-paid';
  } else assert.fail('Unexpected destination '+url);
  if(mode==='timeout')return new Promise(()=>{});
  if(mode==='redirect')return Response.redirect('https://evil.invalid/',302);
  if(mode==='html')return new Response('<html/>',{headers:{'content-type':'text/html'}});
  if(mode==='large')return Response.json({...body,pad:'x'.repeat(33000)});
  if(mode==='rate-limit')return Response.json({error:'PRIVATE ERROR'},{status:429});
  return Response.json(body);
}
const prompt='lower first channel',input=model=>({model,prompt,metadata:{tempo:120,tracks:[]}});
const root=resolve('tests'),dir=mkdtempSync(resolve(root,'free-ai-'));assert.ok(resolve(dir).startsWith(root+sep));
const file=resolve(dir,'temporary.sqlite'),day=86400000;
let app,app2,now=Date.now();
async function start(env=config) {
  const instance=studio({file,env,daily:3,clock:()=>now,timeout:220,provider:freeEngine(env,fakeSend)});
  instance.listen(0,'127.0.0.1');await once(instance,'listening');return instance;
}
const from=a=>'http://127.0.0.1:'+a.address().port;
async function stop(a){if(a?.listening){a.close();await once(a,'close');}}
async function call(path,cookie,body,status=200,server=app,extra={}) {
  const origin=from(server),r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
    headers:{origin,cookie:cookie||'','content-type':'application/json',...extra},body:JSON.stringify(body)});
  const x=await r.json();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),path+' '+r.status+' '+JSON.stringify(x));
  assert.ok(!JSON.stringify(x).includes('fake-router-only')&&!JSON.stringify(x).includes('fake-groq-only')&&!JSON.stringify(x).includes('fake-gemini-only'));
  return {status:r.status,x};
}
const me=async cookie=>(await call('me',cookie)).x;
const request=(row,model,extra={})=>({id:row.id,version:row.version,model,
  prompt,request:randomUUID(),consent:qwenModels.includes(model)?true:externalFreeConsent,...extra});
const used=()=>{
  const db=new DatabaseSync(file);try{return Object.fromEntries(db.prepare('SELECT engine,attempts FROM free_engine_dispatch WHERE period=?').all(Math.floor(now/day)).map(r=>[r.engine,r.attempts]));}finally{db.close();}
};
try {
  assert.deepEqual(freeModelInfo.map(m=>m.id),[qwenSmall,qwenLarge,router,'openrouter/z-ai/glm-5.3:free','openrouter/nvidia/nemotron-3.5-super-vl:free',groq120,groq20,gemini]);
  const missing=freeEngine({...config,STUDIO_OPENROUTER_API_KEY:undefined,STUDIO_GROQ_FREE_PLAN_CONFIRMED:undefined,STUDIO_GEMINI_UNBILLED_CONFIRMED:undefined},fakeSend);
  const disabled=(await missing.engines()).slice(1);
  assert.ok(disabled.every(e=>!e.available&&e.reason));
  for(const id of [router,groq20,gemini])await assert.rejects(missing(input(id)));
  assert.equal(calls.length,0);
  // Direct mock transport responses: fail closed on wrong model, missing or
  // nonzero charge, tool results, redirects, HTML and oversized responses.
  let engine=freeEngine(config,fakeSend);
  assert.equal((await engine.engines()).flatMap(e=>e.models).length,8);
  assert.deepEqual(JSON.parse(await engine(input(router))),plan);
  for(const id of ['openrouter/z-ai/glm-5.3:free','openrouter/nvidia/nemotron-3.5-super-vl:free'])assert.deepEqual(JSON.parse(await engine(input(id))),plan);
  assert.deepEqual(JSON.parse(await engine({...input(groq20),actions:true})),actionPlan);
  assert.deepEqual(JSON.parse(await engine({...input(gemini),prompt:'ambient 80 BPM D minor 24 bars',original:true})),blueprint);
  for(const failure of ['cost','null-response','absent-cost','byok','paid-model']){
    mode=failure;engine=freeEngine(config,fakeSend);
    await assert.rejects(engine(input(router)));
    assert.equal(await engine.available(router),false);
    const n=calls.length;await assert.rejects(engine(input(router)));assert.equal(calls.length,n);
  }
  for(const id of [groq120,gemini])for(const failure of ['wrong','tools','redirect','html','large','rate-limit']){
    mode=failure;await assert.rejects(freeEngine(config,fakeSend)(input(id)));
  }
  mode='ok';calls=[];chats=0;
  // Actual authenticated HTTP routes and persistent provider dispatch budgets.
  app=await start();
  const a=fixture(file,owner),b=fixture(file,'member@studio.invalid');
  const password=(await fetch(from(app)+'/api/register',{method:'POST',headers:{origin:from(app),'content-type':'application/json'},
    body:JSON.stringify({name:'Password fixture',email:'password@studio.invalid',password:randomUUID()})}));
  assert.equal(password.status,200);const p=password.headers.get('set-cookie').split(';')[0];
  const status=await me(a);assert.equal(status.ai.provider,'free');assert.equal(status.ai.access,'verified-google');
  assert.deepEqual(status.ai.models,freeModelInfo.map(m=>m.id));assert.equal(status.ai.sharedRemaining,6);
  assert.equal(status.ai.engines.length,4);assert.equal(status.ai.modelInfo.find(m=>m.id===gemini).pricing,'conditional-free');
  assert.equal((await me(b)).ai.models.length,8);assert.deepEqual((await me(p)).ai.models,[]);
  const x=structuredClone(project);x.name='PRIVATE PROJECT';x.tracks[0].name='PRIVATE TRACK';x.lyrics={0:'PRIVATE'};
  x.tracks[0].notes=[{n:60,s:0,d:1,v:.5}];
  const ap=(await call('projects',a,{project:x})).x,bp=(await call('projects',b,{project:x})).x;
  await call('mix','',request(ap,router),401);
  await call('mix',p,request(ap,router),403);
  await call('mix',a,request(bp,router),404);
  await call('mix',b,request(ap,router),404);
  await call('mix',a,request(ap,router,{consent:true}),400);
  await call('mix',a,request(ap,qwenSmall,{consent:externalFreeConsent}),400);
  await call('mix',a,request(ap,'openrouter/auto'),400);
  await call('mix',a,request(ap,'gpt-6.3-astra'),400);
  await call('mix',a,request(ap,router,{metadata:x}),400);
  await call('mix',a,request(ap,router),403,app,{origin:'https://evil.invalid'});
  assert.equal(calls.length,0);assert.equal(chats,0);assert.deepEqual(used(),{});
  await call('actions',a,request(ap,qwenSmall),400);
  await call('mix',a,request(ap,qwenSmall),400);
  await call('actions',a,request(ap,qwenLarge),400);
  const first=(await call('blueprint',a,request(ap,qwenSmall,{prompt:'ambient 80 BPM D minor 24 bars'}))).x;
  assert.deepEqual(first.plan,blueprint);assert.ok(localLast.format.properties.genre);
  assert.equal(chats,1);assert.deepEqual(used(),{ollama:1});assert.equal((await me(a)).quota.remaining,2);
  await call('mix',a,request(ap,qwenLarge),429);assert.equal(chats,1);
  await call('blueprint/approve',b,{id:ap.id,version:ap.version,token:first.token,plan:first.plan},409);
  await call('blueprint/approve',a,{id:ap.id,version:ap.version,token:first.token,plan:first.plan});
  const two=(await call('mix',b,request(bp,router))).x;assert.deepEqual(two.plan,plan);
  assert.equal((await me(b)).quota.remaining,2);
  const three=(await call('blueprint',a,request(ap,gemini,{prompt:'ambient 80 BPM D minor 24 bars'}))).x;
  assert.deepEqual(three.plan,blueprint);assert.equal((await me(a)).quota.remaining,1);
  assert.deepEqual(used(),{gemini:1,ollama:1,openrouter:1});
  mode='timeout';
  await call('mix',b,request(bp,groq20),504);
  assert.equal((await me(b)).quota.remaining,2);assert.equal(used().groq,1);
  mode='cost';
  await call('mix',a,request(ap,router),502);
  assert.equal((await me(a)).quota.remaining,1);assert.equal(used().openrouter,2);
  const or=(await me(a)).ai.engines.find(e=>e.id==='openrouter');
  assert.equal(or.available,false);assert.match(or.reason,/zero-cost verification failed/);
  const sent=calls.length;await call('mix',a,request(ap,router),503);assert.equal(calls.length,sent);
  // Last global dispatch slot is atomic across two independent database handles.
  mode='ok';app2=await start();
  const race=await Promise.all([call('actions',a,request(ap,gemini),[200,429],app),
    call('mix',b,request(bp,groq120),[200,429],app2)]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,429]);
  assert.equal( Object.values(used()).reduce((a,b)=>a+b,0),6);
  assert.equal(calls.length,5);assert.equal(chats,1);
  const final=(await me(a)).ai;assert.equal(final.sharedRemaining,0);assert.deepEqual(final.models,[]);
  await stop(app2);app2=null;await stop(app);app=await start();
  assert.equal((await me(b)).ai.sharedRemaining,0); // persisted across restart
  await call('mix',b,request(bp,groq20),429);
  assert.equal(calls.length,5);
  // Owner-only free mode retains verified-Google access control, no password-only.
  await stop(app);app=await start({...config,STUDIO_FREE_ACCESS:'owner'});
  assert.equal((await me(a)).ai.access,'owner');assert.deepEqual((await me(b)).ai.models,[]);
  assert.deepEqual((await me(p)).ai.models,[]);
  console.log('PASS free adapters/HTTP: eight exact models, local Qwen blueprint capability gate, no external fallback/tools, zero-price-verified OpenRouter suspension, operator free/unbilled gates, consent, redaction, owner/all-Google isolation, per-provider/global atomic quota/refund/persistence. All external API calls mocked; no real key or network request.');
} finally {
  await stop(app2);await stop(app);await stop(stub);rmSync(dir,{recursive:true,force:true});
}

