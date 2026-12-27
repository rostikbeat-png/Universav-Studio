import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {compatible} from '../server/provider.mjs';
import {model,plan} from './ai-fixture.mjs';

let target = model, size = 0, received;
const stub = createServer(async (req,res)=>{
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  received = {url:req.url,key:req.headers.authorization,data:JSON.parse(Buffer.concat(chunks))};
  res.end(JSON.stringify({model:target,choices:[{finish_reason:'stop',
    message:{content:size?'x'.repeat(size):JSON.stringify(plan)}}]}));
});
stub.listen(0,'127.0.0.1');
await once(stub,'listening');
try {
  const provider = compatible({STUDIO_AI_PROVIDER:'compatible',STUDIO_AI_SERVICE_KEY:'fixture',
    STUDIO_AI_PORT:String(stub.address().port),GOOGLE_CLIENT_SECRET:'never forward'});
  const input = {model,prompt:'lower first channel',metadata:{tempo:120,sections:1,tracks:[]},
    signal:AbortSignal.timeout(2000)};
  assert.deepEqual(JSON.parse(await provider(input)),plan);
  assert.equal(received.url,'/v1/chat/completions');
  assert.equal(received.key,'Bearer fixture');
  assert.equal(received.data.model,model);
  assert.ok(!JSON.stringify(received).includes('never forward'));
  assert.deepEqual(JSON.parse(received.data.messages[1].content),{prompt:input.prompt,metadata:input.metadata});
  target = 'another-model';
  await assert.rejects(provider(input));
  target = model;
  size = 40000;
  await assert.rejects(provider(input));
  await assert.rejects(provider({...input,model:'paid'}));
  console.log('PASS loopback compatible adapter, payload, exact ID, mismatched model and response cap');
} finally {
  stub.close();
  await once(stub,'close');
}
