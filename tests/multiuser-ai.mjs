import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {once} from 'node:events';
import {studio} from '../server/main.ts';
import {openai,openaiPolicy,verifiedOpenaiUser,configuredProvider} from '../server/provider.ts';
import {paidConsent} from '../src/mix-plan.mjs';
import {owner,plan,blueprint} from './ai-fixture.mjs';
import {project} from './project.mjs';

const model='gpt-6.3-astra', member='member@studio.invalid', outsider='outsider@studio.invalid';
const base={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',STUDIO_OPENAI_PAID:'1',
  STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:model};
const config={...base,STUDIO_OPENAI_ACCESS:'allowlist',STUDIO_OPENAI_ALLOWED_EMAILS:owner+','+member,
  STUDIO_OPENAI_GLOBAL_DAILY_LIMIT:'5'};
assert.equal(openaiPolicy(base).mode,'owner'); assert.equal(openaiPolicy(base).limit,16);
assert.deepEqual(openaiPolicy({...config,STUDIO_OPENAI_ALLOWED_EMAILS:' '+owner.toUpperCase()+', '+member}).allowed,[owner,member]);
assert.ok(verifiedOpenaiUser(openaiPolicy(config),{email:member,google:member}));
assert.ok(!verifiedOpenaiUser(openaiPolicy(config),{email:member,google:owner}));
for(const env of [
  {...config,STUDIO_OPENAI_GLOBAL_DAILY_LIMIT:undefined}, {...config,STUDIO_OPENAI_ALLOWED_EMAILS:undefined},
  {...config,STUDIO_OPENAI_ALLOWED_EMAILS:owner+','+owner.toUpperCase()},
  {...config,STUDIO_OPENAI_ALLOWED_EMAILS:owner+',bad'}, {...config,STUDIO_OPENAI_ACCESS:'any'},
  {...config,STUDIO_OPENAI_DISABLED:'1'}, {...config,STUDIO_OPENAI_DISABLED:'true'}, {...config,STUDIO_OPENAI_PAID:'0'},
  {...config,STUDIO_OPENAI_API_KEY:undefined}, {...config,STUDIO_OPENAI_MODELS:model+',unknown'},
  {...config,STUDIO_OPENAI_ACCESS:'verified-google',STUDIO_OPENAI_GLOBAL_DAILY_LIMIT:undefined},
  ...['0','-1','1.5','2e1','010','1001',' ',2].map(value=>({...config,STUDIO_OPENAI_GLOBAL_DAILY_LIMIT:value}))
]){
  assert.equal(openaiPolicy(env),null);
  assert.equal(configuredProvider(env),null);
}

const root=resolve('tests'),dir=mkdtempSync(resolve(root,'multi-ai-'));
assert.ok(resolve(dir).startsWith(root+sep));
const file=resolve(dir,'temporary.sqlite'),day=86400000;
let now=Date.UTC(2026,1,1,23,50),mode='ok',sent=0,release,entered;
const actionPlan={actions:[{op:'mix',track:1,field:'gain',value:65}],skipped:[]};
const response=(payload)=>{
  const shape=payload.text.format.name,value=shape==='blueprint'?blueprint:shape==='studio_actions'?actionPlan:plan;
  return Response.json({status:'completed',model,output:[{type:'message',role:'assistant',status:'completed',
    content:[{type:'output_text',text:JSON.stringify(value)}]}]});
};
const fakeSend=async(url,options)=>{
  sent++;
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(options.headers.Authorization,'Bearer fake-only'); assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'omit'); assert.equal(options.cache,'no-store');
  const payload=JSON.parse(options.body),input=JSON.parse(payload.input);
  assert.deepEqual(payload.tools,[]); assert.equal(payload.store,false); assert.equal(payload.max_output_tokens,1536);
  assert.ok(!JSON.stringify(input).includes('PRIVATE') && !JSON.stringify(input).includes('@studio.invalid'));
  if(mode==='error')throw Error('SECRET_MOCK_PROVIDER_FAILURE');
  if(mode==='timeout')return new Promise(()=>{});
  if(mode==='hold')return new Promise(ok=>{release=()=>ok(response(payload));entered();});
  return response(payload);
};
let app,app2;
async function begin(env=config,override=null) {
  const instance=studio({file,env,daily:2,clock:()=>now,timeout:180,
    provider:override??openai(env,fakeSend)});
  instance.listen(0,'127.0.0.1');await once(instance,'listening');
  return instance;
}
const origin=a=>'http://127.0.0.1:'+a.address().port;
async function stop(a){if(a?.listening){a.close();await once(a,'close');}}
function dbRun(fn) {const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}}
function session(email,google=email,{id,expires=now+3*day}={}) {
  const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
  return dbRun(db=>{
    id??=db.prepare('INSERT INTO users(email,name) VALUES(?,?)').run(email,'Synthetic fixture').lastInsertRowid;
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash,id,expires);
    if(google!==null)db.prepare('INSERT INTO google_sessions VALUES(?,?)').run(hash,google);
    return {cookie:'us05='+token,id:Number(id),hash,email};
  });
}
async function call(path,who,body,expected=200,extra={},method=body===undefined?'GET':'POST',server=app) {
  const from=origin(server),r=await fetch(from+'/api/'+path,{method,headers:{origin:from,
    cookie:who?.cookie||'','content-type':'application/json',...extra},body:JSON.stringify(body)});
  const x=await r.json();
  assert.ok((Array.isArray(expected)?expected:[expected]).includes(r.status),path+' -> '+r.status+' '+JSON.stringify(x));
  assert.ok(!JSON.stringify(x).includes('SECRET_MOCK_PROVIDER_FAILURE')&&!JSON.stringify(x).includes('fake-only'));
  return {status:r.status,x};
}
const me=async who=>(await call('me',who)).x;
const shared=()=>dbRun(db=>db.prepare('SELECT attempts FROM openai_daily_dispatch WHERE period=?').get(Math.floor(now/day))?.attempts??0);
const data=(row,extra={})=>({id:row.id,version:row.version,model,prompt:'lower first channel',request:randomUUID(),consent:paidConsent,...extra});
try {
  app=await begin();
  const a=session(owner),b=session(member),c=session(outsider),p=session('pass@studio.invalid',null),
    mismatch=session('mismatch@studio.invalid',member),expired=session('expired@studio.invalid',undefined,{expires:now-1}),
    aOther=session(owner,owner,{id:a.id});
  for(const who of [a,b]) {
    const m=await me(who);
    assert.equal(m.quota.remaining,2);assert.equal(m.ai.access,'allowlist');
    assert.equal(m.ai.sharedRemaining,5);assert.equal(m.ai.sharedLimit,5);assert.equal(m.ai.sharedReset,Math.floor(now/day+1)*day);
    assert.deepEqual(m.ai.models,[model]);assert.ok(!JSON.stringify(m.ai).includes('@'));
  }
  for(const who of [c,p,mismatch])assert.deepEqual((await me(who)).ai.models,[]);
  await call('me',expired,undefined,401);
  const x=structuredClone(project);x.lyrics={0:'PRIVATE'};x.tracks[0].notes=[{n:60,s:0,d:1,v:.5}];
  const ap=(await call('projects',a,{project:x})).x,bp=(await call('projects',b,{project:x})).x;
  await call('mix',null,data(ap),401);
  for(const who of [c,p,mismatch])await call('mix',who,data(ap),403);
  await call('mix',expired,data(ap),401);
  await call('mix',a,data(ap),403,{origin:'https://evil.invalid'});
  await call('mix',a,data(ap),403,{'x-studio-user':String(b.id)});
  await call('mix',a,data(bp),404);
  await call('mix',b,data(ap),404);
  await call('mix',a,data(ap,{version:99}),409);
  await call('mix',a,data(ap,{consent:true}),400);
  await call('mix',a,data(ap,{model:'gpt-unconfigured'}),400);
  await call('mix',a,data(ap,{metadata:x}),400);
  assert.equal(sent,0);assert.equal(shared(),0);
  const request=data(ap),first=(await call('mix',a,request)).x;
  assert.equal(sent,1);assert.equal(shared(),1);assert.equal((await me(a)).quota.remaining,1);
  assert.equal((await me(b)).quota.remaining,2);
  await call('mix',a,request,409);
  assert.equal(sent,1);assert.equal(shared(),1);
  const approval={id:ap.id,version:ap.version,token:first.token,plan:first.plan};
  await call('mix/approve',b,approval,409); // both authorized users, different owner
  await call('mix/approve',aOther,approval,409); // even another session for owner
  await call('mix/approve',a,{...approval,plan:{edits:[plan.edits[0]]}},409);
  await call('mix/approve',a,approval);await call('mix/approve',a,approval,409);
  assert.equal(shared(),1);assert.equal(sent,1);
  // All paid route families share the same aggregate cap.
  const second=(await call('actions',b,data(bp))).x;
  assert.deepEqual(second.plan,actionPlan);assert.equal(shared(),2);assert.equal((await me(b)).quota.remaining,1);
  const locked=structuredClone(x);locked.tracks[0].lock=true;
  const newBp=(await call('projects/'+bp.id,b,{version:bp.version,project:locked},200,{},'PUT')).x;
  await call('actions/approve',b,{id:bp.id,version:bp.version,token:second.token,plan:second.plan},409);
  const latestBp=(await call('projects/'+bp.id,b,{version:newBp.version,project:x},200,{},'PUT')).x;
  mode='error';
  await call('blueprint',a,data(ap,{prompt:'ambient 80 BPM D minor 24 bars'}),502);
  assert.equal(shared(),3);assert.equal((await me(a)).quota.remaining,1);
  mode='timeout';
  await call('mix',b,data(latestBp),504);
  assert.equal(shared(),4);assert.equal((await me(b)).quota.remaining,1);
  mode='ok';
  // Two independent SQLite connections contend for the last dispatch slot.
  app2=await begin();
  const race=await Promise.all([
    call('mix',a,data(ap),[200,429],{},'POST',app),
    call('actions',b,data(latestBp),[200,429],{},'POST',app2)
  ]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,429]);
  assert.equal(shared(),5);assert.equal(sent,5);
  const winner=race[0].status===200?a:b,lose=winner===a?b:a,
    row=winner===a?ap:latestBp,result=winner===a?race[0].x:race[1].x,
    server=winner===a?app:app2,kind=winner===a?'mix':'actions';
  assert.equal((await me(winner)).quota.remaining,0);assert.equal((await me(lose)).quota.remaining,1);
  const exhausted=(await me(lose)).ai;
  assert.equal(exhausted.sharedRemaining,0);assert.deepEqual(exhausted.models,[]);assert.ok(exhausted.reason);
  // Already approved preview can be applied without a new paid request at zero shared budget.
  await call(kind+'/approve',winner,{id:row.id,version:row.version,token:result.token,plan:result.plan},200,{},'POST',server);
  assert.equal(sent,5);assert.equal(shared(),5);
  await stop(app2);app2=null;await stop(app);app=await begin();
  assert.equal((await me(lose)).ai.sharedRemaining,0);
  await call('mix',lose,data(lose===a?ap:latestBp),429);
  assert.equal(sent,5);
  // UTC resets both budgets, while the previous dispatch ledger remains persistent.
  now=Date.UTC(2026,1,2,0,1);
  assert.equal((await me(a)).ai.sharedRemaining,5);assert.equal((await me(a)).quota.remaining,2);
  assert.equal(dbRun(db=>db.prepare('SELECT attempts FROM openai_daily_dispatch WHERE period=?').get(Math.floor(now/day)-1).attempts),5);
  const lockedAgain=(await call('projects/'+latestBp.id,b,{version:latestBp.version,project:locked},200,{},'PUT')).x;
  await call('actions',b,data(lockedAgain),502); // provider attempts charge shared; locked-index output rejected
  assert.equal(shared(),1);assert.equal((await me(b)).quota.remaining,2);
  const temp=session(owner,owner,{id:a.id});
  mode='hold';const started=new Promise(ok=>entered=ok);const job=call('mix',temp,data(ap),401);
  await started;
  dbRun(db=>db.prepare('UPDATE sessions SET expires=? WHERE hash=?').run(now-1,temp.hash));
  release();await job;mode='ok';
  assert.equal(shared(),2);assert.equal((await me(a)).quota.remaining,2);
  // Simulate an interrupted committed dispatch/recovery. The historical global
  // reservation is not refunded even when the user's studio credit is restored.
  now+=2000;
  dbRun(db=>{
    const period=Math.floor(now/day);
    db.exec('BEGIN IMMEDIATE');
    db.prepare("INSERT INTO mix_requests VALUES(?,?,?,'pending')").run(a.id,randomUUID(),now-61000);
    db.prepare('UPDATE users SET spent=1,period=? WHERE id=?').run(period,a.id);
    db.prepare('UPDATE openai_daily_dispatch SET attempts=attempts+1 WHERE period=?').run(period);
    db.exec('COMMIT');
  });
  assert.equal(shared(),3);assert.equal((await me(a)).quota.remaining,2);
  assert.equal((await me(a)).quota.remaining,2);assert.equal(shared(),3);
  assert.equal(sent,7);
  // Explicit all-verified-Google mode, same paid ledger; formerly excluded Google user allowed.
  await stop(app);app=await begin({...config,STUDIO_OPENAI_ACCESS:'verified-google'});
  const cm=await me(c);
  assert.equal(cm.ai.access,'verified-google');assert.deepEqual(cm.ai.models,[model]);assert.equal(cm.ai.sharedRemaining,2);
  for(const who of [p,mismatch])assert.deepEqual((await me(who)).ai.models,[]);
  // Kill switch also denies a previously constructed injected provider.
  await stop(app);app=await begin({...config,STUDIO_OPENAI_DISABLED:'1'},openai(config,fakeSend));
  for(const who of [a,b,c])assert.deepEqual((await me(who)).ai.models,[]);
  await call('mix',a,data(ap),403);assert.equal(sent,7);
  // Default compatibility: owner only; status shape stays unchanged.
  await stop(app);app=await begin(base);
  assert.deepEqual((await me(a)).ai,{provider:'openai',models:[model],reason:''});
  for(const who of [b,c,p,mismatch])assert.deepEqual((await me(who)).ai.models,[]);
  assert.equal(shared(),3);
  console.log('PASS HTTP multi-user GPT: verified allowlist/all-Google/owner-only/kill switch, invalid config, consent/session/ownership, two-connection atomic dispatch race, errors/timeouts/expiry consume global not studio quota, lock/stale/tamper/single approval, UTC reset/restart/recovery, no real paid request');
} finally {await stop(app2);await stop(app);rmSync(dir,{recursive:true,force:true});}

