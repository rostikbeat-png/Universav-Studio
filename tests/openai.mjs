import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {configuredProvider,openai} from '../server/provider.mjs';
import {assistant} from '../server/ai.mjs';
import {paidConsent,mixSnapshot} from '../src/mix-plan.mjs';
import {owner,plan,blueprint} from './ai-fixture.mjs';
import {project} from './project.mjs';

const model='gpt-6.3-astra';
const env={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',
  STUDIO_OPENAI_PAID:'1',STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:model};
for (const key of Object.keys(env))
  assert.equal(configuredProvider({...env,[key]:undefined}),null);
for (const bad of [{STUDIO_OPENAI_PAID:'true'},{STUDIO_OPENAI_API_KEY:' '},
  {STUDIO_AI_PROVIDER:'opencode'},...['',model+',other',model+',',model+','+model].map(STUDIO_OPENAI_MODELS=>({STUDIO_OPENAI_MODELS}))])
  assert.equal(configuredProvider({...env,...bad}),null);

let calls=0, payload, override;
const message = value=>({type:'message',role:'assistant',status:'completed',
  content:[{type:'output_text',text:JSON.stringify(value)}]});
const provider=openai(env,async(url,options)=>{
  calls++;
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer fake-only');
  payload=JSON.parse(options.body);
  const value=payload.text.format.name==='mix'?plan:blueprint;
  return Response.json({status:'completed',model,output:[{type:'reasoning'},message(value)],...override});
});
const prompt='lower first channel';
await assert.rejects(provider({model:'gpt-6.2-sol',prompt}));
await assert.rejects(provider({model,prompt:'x'.repeat(401)}));
await assert.rejects(provider({model,prompt,metadata:'x'.repeat(8192)}));
assert.equal(calls,0);
for (override of [{status:'incomplete'},{model:model+'-snapshot'},{error:{}},{output:[]},
  {output:[{...message(plan),content:[{type:'refusal',refusal:'no'}]}]},
  {output:[message(plan),{type:'function_call'}]},{output:[message(plan),message(plan)]},
  {output:[{...message(plan),status:'incomplete'}]},{pad:'x'.repeat(33000)}])
  await assert.rejects(provider({model,prompt,metadata:mixSnapshot(project)}));

const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users(id INTEGER,spent INTEGER,period INTEGER);
  INSERT INTO users VALUES(1,0,0);
  CREATE TABLE projects(owner INTEGER,id TEXT,version INTEGER,data TEXT);`);
const id=randomUUID(), user={id:1,email:owner,google:owner};
db.prepare('INSERT INTO projects VALUES(1,?,1,?)').run(id,JSON.stringify(project));
let now=86400000;
const options={db,clock:()=>now,daily:8,env,provider};
const ai=assistant(options);
const run=(path='mix',extra={},who=user)=>ai.route('/api/'+path,{
  id,version:1,model,prompt,request:randomUUID(),consent:paidConsent,...extra},()=>who,'session');
calls=0;
assert.deepEqual((await assistant({...options,env:{},provider:null}).status(user)).models,[]);
assert.deepEqual(await ai.status(user),{provider:'openai',models:[model],reason:''});
for (const who of [{...user,google:null},{...user,email:'other'}]) {
  assert.deepEqual((await ai.status(who)).models,[]);
  await assert.rejects(run('mix',{},who),{status:403});
}
for (const extra of [{consent:true},{consent:false},{model:'gpt-6.2-astra'},{metadata:project}])
  await assert.rejects(run('mix',extra),{status:400});
assert.equal(calls,0);
override={output:[message({...plan,extra:1})]};
await assert.rejects(run(),{status:502});
assert.equal(db.prepare('SELECT spent FROM users').get().spent,0);
override=undefined;
assert.deepEqual((await run()).plan,plan);
assert.deepEqual(JSON.parse(payload.input),{prompt,metadata:mixSnapshot(project)});
assert.equal(payload.store,false);
assert.equal(payload.model,model);
assert.deepEqual(payload.tools,[]);
assert.equal(payload.tool_choice,'none');
assert.equal(payload.reasoning.effort,'low');
assert.equal(payload.max_output_tokens,1536);
assert.equal(payload.text.format.type,'json_schema');
assert.equal(payload.text.format.strict,true);
const brief='ambient 80 BPM D minor 24 bars';
assert.deepEqual((await run('blueprint',{prompt:brief})).plan,blueprint);
assert.deepEqual(JSON.parse(payload.input),{prompt:brief});
now+=61000;
for (let i=0;i<6;i++) await run();
now+=61000;
await assert.rejects(run(),{status:429});
assert.equal(calls,9);
db.close();
console.log('PASS OpenAI mock: gates, owner, consent, payload, response, validation, refund and 8-credit limit');
