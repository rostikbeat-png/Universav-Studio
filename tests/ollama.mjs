import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {studio} from '../server/main.ts';
import {configuredProvider} from '../server/provider.ts';
import {actionSchema} from '../server/action-protocol.ts';
import {validateBlueprint,qwenModels} from '../src/mix-plan.mjs';
import {fixture,model,owner,plan,blueprint} from './ai-fixture.mjs';
import {project} from './project.mjs';

const [small,large]=qwenModels;
const actionPlan={actions:[{op:'section',action:'remove',section:2}],skipped:['lyrics']};
let tags=0,chats=0,last,mode='',available=[small,large];
const stub=createServer(async(req,res)=>{
  const chunks=[];
  for await (const chunk of req) chunks.push(chunk);
  assert.equal(req.headers.authorization,undefined);
  if (req.url==='/api/tags') {
    tags++;
    assert.equal(req.method,'GET');
    assert.equal(chunks.length,0);
    if (mode==='tags-timeout') return;
    return res.end(JSON.stringify({models:[...available,model,'qwen3:4b','Qwen3:1.7b'].map(name=>({name}))}));
  }
  assert.equal(req.method,'POST');
  assert.equal(req.url,'/api/chat');
  chats++;
  last=JSON.parse(Buffer.concat(chunks));
  if (mode==='timeout') return;
  if (mode==='redirect') return res.writeHead(307,{Location:'/api/tags'}).end();
  const result=last.format.properties.genre?blueprint:last.format.properties.actions?actionPlan:plan;
  const content=JSON.stringify(mode==='notes'?{...result,notes:[]}:result);
  res.end(JSON.stringify({model:mode==='wrong'?small:last.model,done:true,
    done_reason:mode==='length'?'length':'stop',pad:mode==='huge'?'x'.repeat(33000):'',
    message:{role:'assistant',content,...(mode==='tools'?{tool_calls:[{}]}:{})}}));
});
stub.listen(0,'127.0.0.1');
await once(stub,'listening');
const env={STUDIO_AI_PROVIDER:'ollama',STUDIO_AI_OWNER_EMAIL:owner,
  STUDIO_AI_PORT:String(stub.address().port),STUDIO_AI_SERVICE_KEY:'must-not-send'};
const dir=mkdtempSync(resolve('tests/ollama-')),file=resolve(dir,'temp.sqlite');
const app=studio({file,env,timeout:300});
app.listen(0,'127.0.0.1');
await once(app,'listening');
try {
  const origin=`http://127.0.0.1:${app.address().port}`;
  const cookie=fixture(file),other=fixture(file,'other@studio.invalid');
  async function call(path,body,status=200,session=cookie) {
    const r=await fetch(`${origin}/api/${path}`,{method:body?'POST':'GET',
      headers:{cookie:session,origin,'content-type':'application/json'},body:JSON.stringify(body)});
    const value=await r.json();
    assert.equal(r.status,status,JSON.stringify(value));
    return value;
  }
  for (const STUDIO_AI_PORT of [undefined,'0','8767','65536','11434/','localhost:11434'])
    assert.equal(configuredProvider({...env,STUDIO_AI_PORT}),null);
  for (const STUDIO_AI_PROVIDER of [undefined,'opencode','Ollama','ollama '])
    assert.equal(configuredProvider({...env,STUDIO_AI_PROVIDER}),null);
  assert.equal(configuredProvider({...env,STUDIO_AI_PROVIDER:'compatible'}).installed,undefined);
  assert.deepEqual((await call('me',undefined,200,other)).ai.models,[]);
  assert.equal(tags,0);
  assert.deepEqual((await call('me')).ai,{provider:'ollama',reason:'',models:qwenModels});
  const {id,version}=await call('projects',{project:{...project,lyrics:{0:'PRIVATE'}}});
  const data=()=>({id,version,model:large,request:randomUUID(),consent:true,prompt:'ambient 80 BPM D minor 24 bars'});
  await call('blueprint',data(),403,other);
  for (const bad of [model,'qwen3','qwen3:4b',large+' ',small.toUpperCase()])
    await call('mix',{...data(),model:bad},400);
  for (const prompt of ['reconstruct a protected song','copy a hit','in the style of Artist','відтвори пісню','ambient named song'])
    await call('blueprint',{...data(),prompt},400);
  await call('mix',{...data(),prompt:'remake that song'},400);
  assert.equal(chats,0);
  assert.deepEqual((await call('mix',{...data(),model:small,prompt:'lower first channel'})).plan,plan);
  assert.equal(last.think,false);
  assert.equal(last.stream,false);
  assert.ok(last.options.num_predict<=900 && last.options.temperature<0.3);
  assert.ok(last.format.properties.edits && !last.tools);
  assert.ok(!JSON.stringify(last).includes('PRIVATE'));
  const result=await call('blueprint',data());
  assert.equal(last.model,large);
  assert.deepEqual(JSON.parse(last.messages[1].content),{prompt:data().prompt});
  assert.deepEqual(result.plan,blueprint);
  const approval={id,version,token:result.token,plan:blueprint};
  await call('mix/approve',approval,409);
  await call('blueprint/approve',{...approval,plan:{...blueprint,bars:32}},409);
  await call('blueprint/approve',approval);
  await call('blueprint/approve',approval,409);
  assert.equal((await call('projects')).length,1);
  for (const bad of [{notes:[]},{genre:'unknown'},{bars:17},{key:5},{tempo:181},{mode:'other'},
    {main:{energy:'high',focus:'voice'}},{intro:{...blueprint.intro,lyrics:''}}])
    assert.throws(()=>validateBlueprint({...blueprint,...bad}));
  mode='notes';
  await call('blueprint',data(),502);
  mode='timeout';
  await call('mix',data(),504);
  assert.equal((await call('me')).quota.remaining,6);
  assert.equal(tags,1);
  const chat=configuredProvider(env);
  mode='';
  assert.deepEqual(JSON.parse(await chat({...data(),actions:true,metadata:{}})),actionPlan);
  assert.deepEqual(last.format,JSON.parse(JSON.stringify(actionSchema)));
  for (mode of ['wrong','huge','redirect','length','tools'])
    await assert.rejects(chat({...data(),signal:AbortSignal.timeout(1500)}));
  available=[small];
  assert.deepEqual(await configuredProvider({...env,STUDIO_AI_HOST:'invalid.invalid'}).installed(),[small]);
  const limited=configuredProvider(env);
  assert.deepEqual(await limited.installed(),[small]);
  await assert.rejects(limited(data()));
  mode='tags-timeout';
  await assert.rejects(configuredProvider(env).installed());
  console.log('PASS native Ollama discovery, scope, config, payload, model, caps, timeouts, refunds, blueprint and approvals');
} finally {
  await Promise.all([app,stub].map(s=>new Promise(r=>s.close(r))));
  rmSync(dir,{recursive:true,force:true});
}
