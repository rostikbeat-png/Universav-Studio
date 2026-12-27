// Explicit free-only engines, no automatic retry/fallback, no account discovery.
// Primary API documentation checked 2026-12-25:
// https://openrouter.ai/openrouter/free
// https://openrouter.ai/docs/guides/routing/provider-selection
// https://openrouter.ai/docs/cookbook/administration/usage-accounting
// https://console.groq.com/docs/rate-limits
// https://console.groq.com/docs/structured-outputs
// https://console.groq.com/docs/billing-faqs
// https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
// https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite
// https://aistudio.google.com/docs/structured-output
// Groq/Gemini have both paid and free account/project tiers. A key alone cannot
// prove which tier is active; operator confirmation is necessary, never inferred.
import {qwenModels} from '../src/mix-plan.mjs';

type Engine = keyof typeof engineNames;
type Task = 'mix' | 'blueprint' | 'actions';
export type FreeRequest = {
  model: string; prompt: string; metadata?: unknown;
  original?: boolean; actions?: boolean; mastering?: boolean; signal?: AbortSignal;
};
type Options = {
  send?: typeof fetch;
  local?: null | (((input: FreeRequest) => Promise<string>) & {installed(): Promise<string[]>});
  protocol?: {schemas: Record<Task,unknown>; instructions: Record<Task,string>};
};
type Fields = Record<string,unknown>;
function fields(value: unknown): Fields {
  if(!value || typeof value!=='object')throw Error();
  return value as Fields;
}

export const externalFreeConsent='external-free-v1';
const tasks=Object.freeze(['mix','blueprint','actions']);
const make=(id: string,label: string,provider: Engine,pricing: string,supported: readonly string[]=tasks)=>Object.freeze({id,label,provider,external:provider!=='ollama',
  free:true,pricing,consent:provider==='ollama'?true:externalFreeConsent,tasks:Object.freeze([...supported]),
  ...(provider==='groq'||provider==='gemini'?{notice:'Operator-confirmed free tier; billing status is not independently verified. Keep billing disabled.'}:
    provider==='openrouter'?{notice:'Configured zero-price routing; live access not verified.'}:{})});
export const freeModelInfo=Object.freeze([
  make(qwenModels[0],'Qwen3 1.7B · Ollama (track planning)','ollama','local',['blueprint']),
  make(qwenModels[1],'Qwen3 4B Instruct · Ollama (planning + mix)','ollama','local',['blueprint','mix','mastering']),
  make('openrouter/free','OpenRouter Free Models Router','openrouter','zero-price'),
  make('openrouter/z-ai/glm-5.3:free','GLM 5.3 Free · OpenRouter','openrouter','zero-price'),
  make('openrouter/nvidia/nemotron-3.5-super-vl:free','Nemotron 3.5 Super VL Free · OpenRouter','openrouter','zero-price'),
  make('groq/openai/gpt-oss-20b','Groq GPT-OSS 20B (conditional free tier)','groq','conditional-free'),
  make('groq/openai/gpt-oss-120b','Groq GPT-OSS 120B (conditional free tier)','groq','conditional-free'),
  make('gemini/gemini-3.5-flash-lite','Gemini 3.5 Flash-Lite (unbilled project)','gemini','conditional-free')
]);
const engineNames=Object.freeze({ollama:'Ollama',openrouter:'OpenRouter',groq:'Groq',gemini:'Gemini'});
const defaultLimits={ollama:80,openrouter:30,groq:30,gemini:10};
const highestLimits={ollama:1000,openrouter:50,groq:100,gemini:100};
const emailKey=(value: unknown)=>{
  if(typeof value!=='string')return null;
  const email=value.trim().normalize('NFKC').toLowerCase();
  return email.length<=254&&/^[^\s@\x00-\x1f\x7f]+@[^\s@.\x00-\x1f\x7f]+(?:\.[^\s@.\x00-\x1f\x7f]+)+$/.test(email)?email:null;
};
const integerLimit=(raw: unknown,maximum: number)=>typeof raw==='string'&&/^[1-9]\d{0,3}$/.test(raw)&&+raw<=maximum?+raw:0;
const validKey=(value: unknown)=>typeof value==='string'&&value.length>=8&&value.length<=512&&/^[!-~]+$/.test(value);
export function freePolicy(env: NodeJS.ProcessEnv={}) {
  if(env.STUDIO_AI_PROVIDER!=='free'||![undefined,'0'].includes(env.STUDIO_FREE_DISABLED)||
     env.STUDIO_HTTPS_ORIGIN)return null; // deliberately local-only until a separate hosting review
  const mode=env.STUDIO_FREE_ACCESS??'owner', owner=emailKey(env.STUDIO_AI_OWNER_EMAIL);
  if(!['owner','verified-google'].includes(mode)||(mode==='owner'&&!owner))return null;
  const limit=env.STUDIO_FREE_GLOBAL_DAILY_LIMIT===undefined&&mode==='owner'?100:
    integerLimit(env.STUDIO_FREE_GLOBAL_DAILY_LIMIT,1000);
  if(!limit)return null;
  const limits={} as Record<Engine,number>;
  for(const id of Object.keys(engineNames) as Engine[]){
    const raw=env['STUDIO_FREE_'+id.toUpperCase()+'_DAILY_LIMIT'];
    limits[id]=raw===undefined?defaultLimits[id]:integerLimit(raw,highestLimits[id]);
    if(!limits[id])return null;
  }
  return Object.freeze({mode,owner,limit,limits:Object.freeze(limits)});
}
export function verifiedFreeUser(policy: ReturnType<typeof freePolicy>,user: unknown) {
  if(!user || typeof user!=='object' || !('email' in user) || !('google' in user))return false;
  const email=emailKey(user?.email);
  return !!policy&&!!email&&email===user.email&&email===user.google&&
    (policy.mode==='verified-google'||email===policy.owner);
}
function hasUnexpected(v: unknown) {return Array.isArray(v)?v.length>0:!!v;}
function chatText(data: Fields) {
  if(!Array.isArray(data.choices)||data.choices.length!==1)throw Error();
  const choice=fields(data.choices[0]), msg=fields(choice.message);
  if(data.error||data.refusal||
    choice.finish_reason!=='stop'||msg?.role!=='assistant'||msg.refusal||hasUnexpected(msg.tool_calls)||
    hasUnexpected(msg.function_call)||hasUnexpected(msg.executed_tools)||hasUnexpected(choice.executed_tools)||
    typeof msg.content!=='string'||!msg.content.trim()||Buffer.byteLength(msg.content)>4096)throw Error();
  return msg.content;
}
async function jsonResponse(send: typeof fetch,url: string,key: string,body: object,signal: AbortSignal,gemini=false) {
  const response=await send(url,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal,
    headers:{'Content-Type':'application/json',Accept:'application/json',
      ...(gemini?{'x-goog-api-key':key}:{Authorization:'Bearer '+key})},
    body:JSON.stringify(body)});
  if(response.redirected||response.url&&response.url!==url||response.status!==200||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||!response.body){
    try{await response.body?.cancel();}catch{}throw Error();
  }
  const cap=32768,declared=response.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>cap)){
    try{await response.body.cancel();}catch{}throw Error();
  }
  let bytes=0;const chunks=[];
  for await(const chunk of response.body){
    bytes+=chunk.length;if(bytes>cap)throw Error();
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;
}
const costZero=(d: unknown): d is Fields=>{
  if(!d || typeof d!=='object' || !('usage' in d))return false;
  const usage=d.usage as Fields | undefined;
  return usage?.cost===0&&usage.is_byok!==true&&
  (!usage.cost_details||Object.values(usage.cost_details).every(v=>v==null||v===0));
};
const safeFreeResult=(id: unknown)=>id==='openrouter/free'||typeof id==='string'&&/^[\w.-]+\/[\w.:-]+:free$/.test(id);

export function freeProvider(env: NodeJS.ProcessEnv,{send=globalThis.fetch,local,protocol}: Options={}) {
  const policy=freePolicy(env);
  if(!policy||!protocol)return null;
  const keys={openrouter:env.STUDIO_OPENROUTER_API_KEY,groq:env.STUDIO_GROQ_API_KEY,gemini:env.STUDIO_GEMINI_API_KEY};
  const known=(id: unknown)=>freeModelInfo.find(m=>m.id===id);
  let costStop=false;
  function reason(id: Engine) {
    if(id==='ollama')return local?'':'Ollama not reachable or no approved local Qwen models installed.';
    if(!validKey(keys[id]))return 'API key not configured.';
    if(id==='openrouter'&&costStop)return 'OpenRouter zero-cost verification failed. Restart after checking the account.';
    if(id==='groq'&&env.STUDIO_GROQ_FREE_PLAN_CONFIRMED!=='1')return 'Free Groq account confirmation required.';
    if(id==='gemini'&&env.STUDIO_GEMINI_UNBILLED_CONFIRMED!=='1')return 'Unbilled Gemini project confirmation required.';
    return '';
  }
  async function localModels(){
    try{return local?await local.installed():[];}catch{return [];}
  }
  async function available(id: string){
    const model=known(id);
    return !!model&&!reason(model.provider)&&(model.provider!=='ollama'||(await localModels()).includes(id));
  }
  async function engines(){
    const installed=await localModels();
    return Object.entries(engineNames).map(([id,label])=>{
      let why=reason(id as Engine);
      const models=why?[]:freeModelInfo.filter(m=>m.provider===id&&(id!=='ollama'||installed.includes(m.id)));
      if(!models.length&&!why)why='Ollama not reachable or no approved local Qwen models installed.';
      return {id,label,available:!!models.length,reason:why,models};
    });
  }

  async function run({model,prompt,metadata,original=false,actions=false,mastering=false,signal=AbortSignal.timeout(30000)}: FreeRequest) {
    const m=known(model);
    if(!m||typeof prompt!=='string'||!prompt.trim()||prompt.length>400||
        original&&actions||!m.tasks.includes(mastering?'mastering':actions?'actions':original?'blueprint':'mix')||!(await available(model)))throw Error();
    if(m.provider==='ollama')return local!({model,prompt,metadata,original,actions,mastering,signal});
    // Only the explicit user prompt and server-constructed redacted metadata.
    const input=JSON.stringify(original?{prompt}:{prompt,metadata});
    if(Buffer.byteLength(input)>8192)throw Error();
    const kind=actions?'actions':original?'blueprint':'mix',schema=protocol!.schemas[kind],system=protocol!.instructions[kind];
    const format={type:'json_schema',json_schema:{name:'studio_'+kind,strict:true,schema}};
    const messages=[{role:'system',content:system},{role:'user',content:input}];
    if(m.provider==='openrouter'){
      const data=await jsonResponse(send,'https://openrouter.ai/api/v1/chat/completions',keys.openrouter!,{
        model:model==='openrouter/free'?model:model.slice('openrouter/'.length),messages,stream:false,max_tokens:1536,temperature:0.15,
        response_format:format,provider:{allow_fallbacks:false,require_parameters:true,
          data_collection:'deny',max_price:{prompt:0,completion:0,request:0,image:0}},
      },signal);
      // Free router may return the actual selected free variant. Never silently
      // accept a paid model or an absent/nonzero/unverified cost field.
      if(!costZero(data)||!safeFreeResult(data.model)||model!=='openrouter/free'&&data.model!==model.slice('openrouter/'.length)){costStop=true;throw Error();}
      return chatText(data);
    }
    if(m.provider==='groq'){
      // Current free-plan models have strict structured outputs. Do not send
      // tool, browsing, code-execution, batch or other paid product parameters.
      const native=model.slice('groq/'.length);
      const data=fields(await jsonResponse(send,'https://api.groq.com/openai/v1/chat/completions',keys.groq!,{
        model:native,messages,stream:false,max_completion_tokens:1536,temperature:0.15,
        reasoning_effort:'low',response_format:format,
      },signal));
      if(data.model!==native)throw Error();
      return chatText(data);
    }
    const native='gemini-3.5-flash-lite';
    // Dedicated unbilled Gemini Developer API project, no search/grounding,
    // cache, tools, images, audio, batches, files or stateful interaction IDs.
    const data=fields(await jsonResponse(send,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      keys.gemini!,{systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:input}]}],
        generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema,maxOutputTokens:1536,temperature:0.15},
        tools:[]},signal,true));
    if(!Array.isArray(data.candidates)||data.candidates.length!==1)throw Error();
    const c=fields(data.candidates[0]),content=fields(c.content);
    if(data.error||(data.promptFeedback as Fields | undefined)?.blockReason||data.modelVersion!==native||
       c.finishReason!=='STOP'||
       content.role!=='model'||c.groundingMetadata||c.urlContextMetadata||
       !Array.isArray(content.parts))throw Error();
    const parts=content.parts.map(fields);
    if(parts.some(p=>typeof p?.text!=='string'||p.functionCall||p.functionResponse||p.executableCode||
      p.codeExecutionResult||p.inlineData||p.fileData))throw Error();
    const output=parts.filter(p=>p.thought!==true);
    if(output.length!==1||typeof output[0].text!=='string'||!output[0].text.trim()||Buffer.byteLength(output[0].text)>4096)throw Error();
    return output[0].text;
  }
  return Object.assign(run,{free:true,policy,known,available,engines});
}

