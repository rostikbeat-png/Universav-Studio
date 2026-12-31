// The list of free engines: a new entry, levels of models, two accounts, and counts from the old table.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {studio} from '../server/main.ts';
import {freeEngine} from '../server/provider.ts';
import {freePolicy,freeModelInfo} from '../server/free-providers.ts';
import {aiTasks,externalFreeConsent,freeEngines,paidConsent} from '../src/mix-plan.mjs';
import {owner,fixture,plan} from './ai-fixture.mjs';
import {project} from './project.mjs';

const about={uk:'Тестова модель.',en:'A test model.'},tasks=['mix','blueprint','actions'];
const entry={id:'demo',label:'Demo',adapter:'openai-compatible',pricing:'conditional-free',limit:3,maxLimit:20,
  url:'https://api.demo.invalid/v1/chat/completions',tokenField:'max_tokens',models:[
    {id:'demo/plain-1',label:'Demo plain',level:'free',tasks,name:'Plain',about},
    {id:'demo/strong-1',label:'Demo strong',level:'pro',tasks,name:'Strong',about},
  ]};
const catalogue=[...freeEngines,entry];
const base={STUDIO_AI_PROVIDER:'free',STUDIO_AI_OWNER_EMAIL:owner,STUDIO_FREE_ACCESS:'verified-google',
  STUDIO_FREE_GLOBAL_DAILY_LIMIT:'20',STUDIO_AI_PORT:'11556'};
const env={...base,STUDIO_DEMO_API_KEY:'fake-demo-only',STUDIO_DEMO_FREE_PLAN_CONFIRMED:'1',STUDIO_FREE_DEMO_DAILY_LIMIT:'2',
  STUDIO_GROQ_API_KEY:'fake-groq-only',STUDIO_GROQ_FREE_PLAN_CONFIRMED:'1'};
let calls=[],mode='ok';
async function send(url,o) {
  const body=JSON.parse(o.body);calls.push({url,body,key:o.headers.Authorization});
  assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');assert.equal(body.tools,undefined);
  const content=mode==='long'?'x'.repeat(4097):JSON.stringify(plan);
  return Response.json({model:mode==='wrong'?'other':body.model,
    choices:[{finish_reason:'stop',message:{role:'assistant',content}}],...(mode==='large'?{pad:'x'.repeat(33000)}:{})});
}
const day=86400000,now=Date.now(),period=Math.floor(now/day);
const dir=mkdtempSync(resolve('tests/free-catalogue-'));
const open=[];
async function start(file,settings=env,list=catalogue) {
  const app=studio({file,env:settings,clock:()=>now,provider:freeEngine(settings,send,list)});
  open.push(app);app.listen(0,'127.0.0.1');await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  return async(path,cookie,body,status=200)=>{
    const r=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',
      headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)}),x=await r.json();
    assert.equal(r.status,status,path+' '+JSON.stringify(x));
    assert.ok(!JSON.stringify(x).includes('fake-'));
    return x;
  };
}
const read=(file,sql,...args)=>{const db=new DatabaseSync(file);try{return db.prepare(sql).all(...args).map(r=>({...r}));}finally{db.close();}};
const counts=file=>Object.fromEntries(read(file,'SELECT engine,attempts FROM free_engine_dispatch WHERE period=?',period).map(r=>[r.engine,r.attempts]));
const ask=(row,model,extra={})=>({id:row.id,version:row.version,model,prompt:'lower first channel',request:randomUUID(),consent:externalFreeConsent,...extra});
try {
  // The shipped list: nothing above the free level, the same limits and consents as before the list existed.
  assert.ok(freeModelInfo.every(m=>m.level==='free'&&m.consent===(m.external?'external-free-v1':true)));
  assert.deepEqual({...freePolicy(base).limits},{ollama:80,openrouter:30,groq:30,gemini:10});
  const {parts,beat,assistant,...plans}=aiTasks;
  assert.deepEqual(Object.keys(plans),['mix','blueprint','actions','mastering']);
  for(const task of Object.values(plans)){
    assert.deepEqual([task.maxTokens,task.localTokens,task.maxBytes,task.inputBytes],[1536,900,4096,8192]);
    assert.deepEqual(task.consent,{local:true,external:'external-free-v1',paid:paidConsent});
  }
  assert.deepEqual([parts.maxTokens,parts.localTokens,parts.maxBytes,parts.inputBytes],[4096,4096,16384,8192]);
  assert.deepEqual(parts.consent,{local:true,external:'external-free-notes-v1',paid:'openai-paid-v1-notes'});
  assert.deepEqual([assistant.maxTokens,assistant.maxBytes,assistant.inputBytes],[2048,12288,8192]);
  assert.deepEqual(assistant.consent,{local:true,external:'external-free-chat-v1',paid:'openai-paid-v1-chat'});
  assert.deepEqual([beat.maxTokens,beat.maxBytes,beat.inputBytes,beat.consent.external],[4096,16384,8192,'external-free-beat-v2']);

  // Damaged entries are refused at the start.
  const model=entry.models[0];
  for(const bad of [{id:'Demo'},{id:'openai',models:[{...model,id:'openai/x'}]},{id:'groq',models:[{...model,id:'groq/x'}]},
    {url:'http://api.demo.invalid/v1'},{url:undefined},{url:'https://user@api.demo.invalid/v1'},{url:'https://api.demo.invalid/v1?key=1'},
    {adapter:'other'},{pricing:'zero-price'},{pricing:'local'},{limit:0},{limit:21},{pause:0},{pause:'60'},{models:[]},
    {models:[{...model,id:'vendor/x'}]},{models:[model,model]},{models:[{...model,level:'vip'}]},{models:[{...model,tasks:['other']}]}])
    assert.throws(()=>freeEngine(env,send,[...freeEngines,{...entry,...bad}]),/Invalid free engine entry/,JSON.stringify(bad));
  assert.equal(freePolicy({...env,STUDIO_FREE_DEMO_DAILY_LIMIT:'21'},catalogue),null);

  // Own key and own confirmation: those of Groq do not open it.
  const engineState=async settings=>(await freeEngine(settings,send,catalogue).engines()).find(e=>e.id==='demo');
  assert.equal((await engineState({...env,STUDIO_DEMO_API_KEY:undefined})).reason,'API key not configured.');
  for(const value of [undefined,'0','true']){
    const settings={...env,STUDIO_DEMO_FREE_PLAN_CONFIRMED:value};
    assert.equal((await engineState(settings)).reason,'Free Demo account confirmation required.');
    await assert.rejects(freeEngine(settings,send,catalogue)({model:'demo/plain-1',prompt:'test',metadata:{}}));
  }
  assert.equal(calls.length,0);
  const direct=freeEngine(env,send,catalogue),input={model:'demo/plain-1',prompt:'test',metadata:{}};
  for(mode of ['wrong','long','large'])await assert.rejects(direct(input));
  mode='ok';assert.deepEqual(JSON.parse(await direct(input)),plan);
  assert.equal(calls[0].url,entry.url);assert.equal(calls[0].key,'Bearer fake-demo-only');
  assert.equal(calls[0].body.model,'plain-1');assert.equal(calls[0].body.max_tokens,1536);
  assert.equal(calls[0].body.max_completion_tokens,undefined);assert.equal(calls[0].body.reasoning_effort,undefined);
  await assert.rejects(freeEngine(env,send)(input)); // not in the shipped list
  calls=[];

  // Two verified accounts: the same models, own credits, one shared budget.
  const file=resolve(dir,'new.sqlite'),call=await start(file);
  assert.deepEqual(read(file,"SELECT name FROM sqlite_master WHERE name='free_daily_dispatch'"),[]);
  const a=fixture(file,owner),b=fixture(file,'member@studio.invalid');
  const me=async cookie=>call('me',cookie),ai=async cookie=>(await me(cookie)).ai;
  const ownerAi=await ai(a),guestAi=await ai(b),usable=['groq/openai/gpt-oss-20b','groq/openai/gpt-oss-120b','demo/plain-1'];
  assert.deepEqual(ownerAi.models,usable);assert.deepEqual(guestAi.models,usable);
  assert.deepEqual(guestAi.modelInfo,ownerAi.modelInfo);
  assert.equal((await me(a)).owner,true);assert.equal((await me(b)).owner,false);
  const demo=ownerAi.engines.find(e=>e.id==='demo');
  assert.ok(demo.available);assert.equal(demo.limit,2);assert.equal(demo.remaining,2);
  assert.deepEqual(demo.models.map(m=>[m.id,m.level,m.allowed,m.consent]),[['demo/plain-1','free',true,externalFreeConsent],['demo/strong-1','pro',false,externalFreeConsent]]);
  const reasonFor=(state,id)=>state.engines.find(e=>e.id===id).reason;
  assert.equal(reasonFor(ownerAi,'gemini'),'API key not configured.');
  assert.equal(reasonFor(guestAi,'gemini'),'This engine is not available now.');

  const x=structuredClone(project),ap=await call('projects',a,{project:x}),bp=await call('projects',b,{project:x});
  const locked=await call('mix',a,ask(ap,'demo/strong-1'),403);
  assert.equal(locked.error,'Ця модель недоступна на вашому рівні доступу. Оберіть іншу модель.');
  await call('blueprint',b,ask(bp,'demo/strong-1',{prompt:'ambient 80 BPM'}),403);
  await call('actions',b,ask(bp,'demo/strong-1'),403);
  assert.equal(calls.length,0);assert.deepEqual(counts(file),{});
  assert.equal((await me(a)).quota.remaining,8);assert.equal((await me(b)).quota.remaining,8);
  assert.deepEqual(read(file,'SELECT * FROM mix_requests'),[]);

  for(const consent of [true,undefined,paidConsent])await call('mix',a,ask(ap,'demo/plain-1',{consent}),400);
  assert.equal(calls.length,0);
  assert.deepEqual((await call('mix',a,ask(ap,'demo/plain-1'))).plan,plan);
  assert.equal((await me(a)).quota.remaining,7);assert.equal((await me(b)).quota.remaining,8);
  assert.equal((await ai(b)).sharedRemaining,19);
  await call('mix',b,ask(bp,'demo/plain-1'));
  assert.equal((await me(a)).quota.remaining,7);assert.equal((await me(b)).quota.remaining,7);
  assert.deepEqual(counts(file),{demo:2});
  const spent=await ai(a);
  assert.equal(spent.sharedRemaining,18);assert.equal(reasonFor(spent,'demo'),'Daily provider dispatch limit reached.');
  assert.ok(!spent.models.includes('demo/plain-1')&&spent.models.includes(usable[0]));
  await call('mix',a,ask(ap,'demo/plain-1'),429);
  await call('mix',b,ask(bp,usable[0]));
  assert.deepEqual(counts(file),{demo:2,groq:1});assert.equal(calls.length,3);
  assert.equal((await me(a)).quota.remaining,7);

  // A database of the version before the list, with counts of today and of another day.
  const old=resolve(dir,'old.sqlite'),oldTable=()=>read(old,'SELECT * FROM free_daily_dispatch ORDER BY period,provider');
  const write=(sql,...args)=>{const db=new DatabaseSync(old);try{db.prepare(sql).run(...args);}finally{db.close();}};
  write("CREATE TABLE free_daily_dispatch(period INTEGER,provider TEXT CHECK(provider IN ('ollama','openrouter','groq','gemini')), attempts INTEGER NOT NULL CHECK(attempts>=0),PRIMARY KEY(period,provider))");
  for(const row of [[period,'groq',28],[period,'gemini',10],[period-1,'groq',30]])write('INSERT INTO free_daily_dispatch VALUES(?,?,?)',...row);
  const before=oldTable(),schema=read(old,"SELECT sql FROM sqlite_master WHERE name='free_daily_dispatch'");
  const limits={...env,STUDIO_FREE_GLOBAL_DAILY_LIMIT:'50'};
  const first=await start(old,limits),c=fixture(old,owner),row=await first('projects',c,{project:x});
  assert.deepEqual(counts(old),{gemini:10,groq:28});
  assert.equal((await first('me',c)).ai.sharedRemaining,12);
  await first('mix',c,ask(row,usable[0]));
  const second=await start(old,limits); // another server process on the same file, and a repeated start
  assert.deepEqual(counts(old),{gemini:10,groq:29});
  await second('mix',c,ask(row,usable[0]));
  await first('mix',c,ask(row,usable[0]),429);
  assert.deepEqual(counts(old),{gemini:10,groq:30});
  assert.deepEqual(oldTable(),before);
  // The old version ran again for a while and sent three more.
  write('UPDATE free_daily_dispatch SET attempts=attempts+3 WHERE period=? AND provider=?',period,'groq');
  write('INSERT INTO free_daily_dispatch VALUES(?,?,?)',period,'openrouter',1);
  for(let i=0;i<2;i++){await start(old,limits);assert.deepEqual(counts(old),{gemini:10,groq:33,openrouter:1});}
  assert.deepEqual(read(old,'SELECT engine,attempts FROM free_engine_dispatch WHERE period=?',period-1),[{engine:'groq',attempts:30}]);
  assert.deepEqual(read(old,"SELECT sql FROM sqlite_master WHERE name='free_daily_dispatch'"),schema);
  console.log('PASS free catalogue: one entry adds an engine with its own key, plan confirmation, limit, consent and count; locked level refused before credit and dispatch; two accounts share limits, not credits; old counts carried once. No network.');
} finally {
  for(const app of open){app.close();app.closeAllConnections();await once(app,'close');}
  rmSync(dir,{recursive:true,force:true});
}
