import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {studio} from '../server/main.mjs';
import {freeEngine} from '../server/provider.mjs';
import {fixture,owner} from './ai-fixture.mjs';
import {project} from './project.mjs';
const dir=mkdtempSync(resolve('tests/master-')),db=resolve(dir,'fixture.sqlite');
let count=0,last,invalid=false,external=0;
const model='qwen3:4b-instruct',tone={low:-.5,mid:0,high:.5,ratio:1.2,threshold:-18};
const local=createServer(async(req,res)=>{
 res.setHeader('content-type','application/json');
 if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:model}]}));
 let chunks=[];for await(const chunk of req)chunks.push(chunk);last=JSON.parse(Buffer.concat(chunks));count++;
 assert.equal(last.model,model);assert.equal(last.format.properties.low.minimum,-3);
 res.end(JSON.stringify({model,done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(invalid?{...tone,high:4500}:tone)}}));
});
local.listen(0,'127.0.0.1');await once(local,'listening');
const env={STUDIO_AI_PROVIDER:'free',STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PORT:String(local.address().port),STUDIO_FREE_OLLAMA_DAILY_LIMIT:'8'};
const app=studio({file:db,env,provider:freeEngine(env,()=>{external++;throw Error('external');})});
app.listen(0,'127.0.0.1');await once(app,'listening');
const origin='http://127.0.0.1:'+app.address().port, cookie=fixture(db);
const api=(path,body,method=body?'POST':'GET',auth=cookie)=>fetch(origin+'/api/'+path,{method,headers:{'content-type':'application/json',origin,cookie:auth},body:body&&JSON.stringify(body)});
const metrics={lufs:-21.4,peak:-6.6,crest:13.6,low:30,mid:45,high:25,dynamic:8};
const request=(more={})=>({model,consent:true,target:'stream',request:randomUUID(),metrics,...more});
try{
 let r=await api('mastering',request());assert.equal(r.status,200);assert.deepEqual((await r.json()).plan,tone);
 assert.deepEqual(JSON.parse(last.messages[1].content).metadata,metrics);assert.equal(count,1);
 assert.equal((await (await api('me')).json()).quota.remaining,7);
 r=await api('mastering',request({metrics:{...metrics,name:'private'}}));assert.equal(r.status,400);
 r=await api('mastering',request({model:'openrouter/free'}));assert.equal(r.status,400);
 r=await api('mastering',request({consent:false}));assert.equal(r.status,400);
 assert.equal(count,1);
 invalid=true;r=await api('mastering',request());assert.equal(r.status,502);assert.equal(count,2);
 assert.equal((await (await api('me')).json()).quota.remaining,7);assert.equal(external,0);
 const processing={...tone,gain:-3,target:'stream',enabled:true};
 r=await api('projects',{project:{...project,master:{...project.master,processing}}});assert.equal(r.status,200);
 const row=await r.json();r=await api('projects/'+row.id);assert.equal(r.status,200);
 const body=await r.json();assert.deepEqual(body.project.master.processing,processing);
 r=await api('projects',{project:{...project,master:{...project.master,processing:{...processing,gain:900}}}});assert.equal(r.status,400);
 console.log('PASS mastering local model dispatch, numerical-only payload, strict consent/model fields, bad output refund, no external calls, stage persistence/validation');
}finally{app.close();local.close();await Promise.all([once(app,'close'),once(local,'close')]);rmSync(dir,{recursive:true,force:true});}

