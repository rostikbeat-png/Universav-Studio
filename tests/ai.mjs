import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {studio} from '../server/main.ts';
import {compatible} from '../server/provider.ts';
import {validateMix} from '../src/mix-plan.mjs';
import {fixture,model,owner,plan} from './ai-fixture.mjs';
import {project} from './project.mjs';

const dir = mkdtempSync(resolve('tests/ai-')),file = resolve(dir,'test.sqlite');
let now = Date.now(), handler, calls = 0, last;
const provider = async input => {
  calls++;
  last = input;
  return handler(input);
};
const env = {STUDIO_AI_OWNER_EMAIL:owner};
assert.equal(compatible({...env,STUDIO_AI_PROVIDER:'opencode'}),null);
assert.equal(compatible({...env,STUDIO_AI_PROVIDER:'compatible',STUDIO_AI_PORT:'9999'}),null);
const app = studio({file,env,provider,clock:()=>now,daily:2,timeout:250});
app.listen(0,'127.0.0.1');
await once(app,'listening');
const origin = `http://127.0.0.1:${app.address().port}`;
const cookie = fixture(file), other = fixture(file,'other@studio.invalid');
async function call(path,data,status=200,session=cookie,from=origin,method=data?'POST':'GET') {
  const r = await fetch(origin+'/api/'+path,{method,headers:{cookie:session,origin:from,
    'content-type':'application/json'},body:JSON.stringify(data)});
  const body = await r.json();
  assert.equal(r.status,status,`${path}: ${JSON.stringify(body)}`);
  return body;
}
const balance = async()=> (await call('me')).quota.remaining;
try {
  const x = structuredClone(project);
  x.tracks[3].lock = true;
  x.tracks[0].notes.push({s:5,n:89,d:1,v:0.45});
  x.lyrics = {0:'PRIVATE'};
  const {id,version} = await call('projects',{project:x});
  const foreign = await call('projects',{project:x},200,other);
  const data = () => ({model,id,version,consent:true,prompt:'lower first channel',request:randomUUID()});
  await call('mix',data(),401,'');
  await call('mix',data(),403,other);
  await call('mix',data(),403,cookie,'https://other.invalid');
  await call('mix',{...data(),id:foreign.id},404);
  await call('mix',{...data(),version:2},409);
  for (const bad of [{model:'opencode/paid'},{consent:false},{prompt:'x'.repeat(401)},
    {prompt:'http://example.invalid'},{metadata:x},{request:42}])
    await call('mix',{...data(),...bad},400);
  assert.equal(calls,0);
  const edit = plan.edits[0];
  for (const bad of [{index:4},{index:0},{index:8},{action:'delete'},{value:101},{value:null},{notes:[]}])
    assert.throws(()=>validateMix({edits:[{...edit,...bad}]},x));
  assert.throws(()=>validateMix({...plan,html:'x'},x));
  assert.throws(()=>validateMix({edits:[edit,edit]},x));
  for (const f of [()=>{throw Error('SECRET');},()=>'{',()=> 'x'.repeat(4097),
    ()=>JSON.stringify({edits:[{...edit,index:4}]})]) {
    handler = f;
    assert.ok(!(await call('mix',data(),502)).error.includes('SECRET'));
    assert.equal(await balance(),2);
  }
  handler = ()=>new Promise(()=>{});
  await call('mix',data(),504);
  assert.ok(last.signal.aborted);
  assert.equal(await balance(),2);
  handler = ()=>JSON.stringify(plan);
  const first = data();
  const result = await call('mix',first);
  assert.equal(last.model,model);
  assert.deepEqual(Object.keys(last).sort(),['metadata','model','prompt','signal']);
  assert.deepEqual(last.metadata,{tempo:120,sections:1,tracks:x.tracks.flatMap((t,i)=>i===3?[]:
    [{index:i+1,role:['lead','bass','chords','lead','atmosphere','lead','lead'][i],kind:i,gain:100,pan:0,count:i?0:1}])});
  assert.equal(await balance(),1);
  await call('mix',data(),429);
  now += 61000;
  await call('mix',first,409);
  const approval = {id,version,token:result.token,plan};
  await call('mix/approve',{...approval,plan:{edits:[edit]}},409);
  await call('mix/approve',approval,403,other);
  await call('mix/approve',approval);
  await call('mix/approve',approval,409);
  let release,entered;
  const started = new Promise(r=>entered=r);
  handler = ()=>new Promise(r=>{ release=r; entered(); });
  const duplicate = data();
  const job = call('mix',duplicate);
  await started;
  await call('mix',duplicate,409);
  await call('mix',data(),409);
  await call('analysis',{id,version},429);
  release(JSON.stringify(plan));
  const second = await job;
  assert.equal(calls,7);
  await call('mix',data(),429);
  await call('projects/'+id,{version,project:x},200,cookie,origin,'PUT');
  await call('mix/approve',{...approval,token:second.token},409);
  assert.equal(await balance(),0);
  const db = new DatabaseSync(file);
  db.prepare(`INSERT INTO mix_requests SELECT id,?,?,'pending' FROM users WHERE email=?`)
    .run(randomUUID(),now-61000,owner);
  db.close();
  assert.equal(await balance(),1);
  assert.equal(await balance(),1);
  console.log('PASS AI auth, scope, redaction, exact model, schema, locks, timeout/refund, concurrency, quota, replay, stale and tampered approvals');
} finally {
  app.close();
  await once(app,'close');
  rmSync(dir,{recursive:true,force:true});
}

// A matching password address alone must never pass the Google session gate.
for (const configured of [true,false]) {
  const server = studio({file:':memory:',env:configured?env:{},provider});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const headers = {origin,'content-type':'application/json'};
    const response = await fetch(origin+'/api/register',{method:'POST',headers,
      body:JSON.stringify({name:'Tester',email:owner,password:randomUUID()})});
    assert.equal(response.status,200);
    headers.cookie = response.headers.get('set-cookie').split(';')[0];
    const profile = await (await fetch(origin+'/api/me',{headers})).json();
    assert.deepEqual(profile.ai.models,[]);
    assert.equal((await fetch(origin+'/api/mix',{headers,method:'POST',body:'{}'})).status,403);
  } finally {
    server.close();
    await once(server,'close');
  }
}
console.log('PASS matching password identity denied, disabled default and single recovery');
