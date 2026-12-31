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
import {aiTasks,freeEngines,modelLevels} from '../src/mix-plan.mjs';
import {talkInstructions} from './talk-protocol.ts';
import type {TalkContext} from './talk-protocol.ts';

export type Task = keyof typeof aiTasks;
export type FreeEngineEntry = {
  readonly id: string; readonly label: string; readonly group?: string;
  readonly adapter: string; readonly pricing: string;
  readonly limit: number; readonly maxLimit: number;
  readonly url?: string; readonly body?: Readonly<Record<string,unknown>>; readonly tokenField?: string; readonly pause?: number;
  // The limit of a minute counts the schema: send the outline of a task, when it has one.
  readonly outline?: boolean;
  readonly models: readonly {
    readonly id: string; readonly label: string; readonly level: string; readonly tasks: readonly string[];
    readonly name: string; readonly about: Readonly<Record<'uk'|'en',string>>;
  }[];
};
export type FreeRequest = {
  model: string; prompt: string; metadata?: unknown; task?: Task;
  original?: boolean; actions?: boolean; mastering?: boolean; signal?: AbortSignal;
  effort?: Effort;
  // The last requests and the chosen place, checked by validTalk().
  context?: TalkContext;
};
// How long a reasoning model thinks, when the engine has this setting.
type Effort = 'low' | 'medium';
export type Protocol = {schemas: Partial<Record<Task,unknown>>; instructions: Partial<Record<Task,string>>;
  outlines?: Partial<Record<Task,{schema: unknown; rules: string}>>; ending?: Partial<Record<Task,(prompt: string)=>string>>};
type Options = {
  send?: typeof fetch;
  local?: null | (((input: FreeRequest) => Promise<string>) & {installed(): Promise<string[]>});
  protocol?: Protocol;
  catalogue?: readonly FreeEngineEntry[];
};
type Fields = Record<string,unknown>;
function fields(value: unknown): Fields {
  if(!value || typeof value!=='object')throw Error();
  return value as Fields;
}

export const taskOf=({task,original,actions,mastering}: Pick<FreeRequest,'task'|'original'|'actions'|'mastering'>): Task=>
  task??(mastering?'mastering':actions?'actions':original?'blueprint':'mix');
// Only the explicit user prompt, the conversation and server-constructed redacted metadata. A new track has no past.
export const inputOf=(request: FreeRequest)=>{
  const {prompt,metadata,context}=request;
  return JSON.stringify(taskOf(request)==='blueprint'?{prompt}:{...(context?{context}:{}),prompt,metadata});
};
// The rules about the conversation are here and not in the input, which is data only.
export const systemOf=(request: FreeRequest,instructions: string)=>
  request.context&&taskOf(request)!=='blueprint'?instructions+'\n\n'+talkInstructions:instructions;
// JSON escaping and the reasoning text make the envelope larger than the answer inside it.
export const responseLimit=(task: Task)=>Math.max(32768,aiTasks[task].maxBytes*4);

const pricingOf: Record<string,string>={ollama:'local',openrouter:'zero-price','openai-compatible':'conditional-free',gemini:'conditional-free'};
const notices: Record<string,string>={
  'conditional-free':'Operator-confirmed free tier; billing status is not independently verified. Keep billing disabled.',
  'zero-price':'Configured zero-price routing; live access not verified.'};
const modelInfo=(catalogue: readonly FreeEngineEntry[])=>Object.freeze(catalogue.flatMap(({id: provider,pricing,models})=>
  models.map(({id,label,level,tasks})=>{
    const external=pricing!=='local';
    return Object.freeze({id,label,provider,external,free:true,pricing,level,
      consent:external?aiTasks.mix.consent.external:aiTasks.mix.consent.local,tasks:Object.freeze([...tasks]),
      ...(notices[pricing]?{notice:notices[pricing]}:{})});
  })));
export const freeModelInfo=modelInfo(freeEngines);

function httpsUrl(value: unknown) {
  if(typeof value!=='string'||!URL.canParse(value))return false;
  const url=new URL(value);
  return url.protocol==='https:'&&url.href===value&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash;
}
function checkCatalogue(catalogue: readonly FreeEngineEntry[]) {
  const seen=new Set<string>();
  const unique=(id: string)=>!seen.has(id)&&!!seen.add(id);
  for(const e of catalogue){
    // The id names the settings of the engine: "openai" would read the key of the paid API.
    const valid=/^[a-z][a-z0-9]{1,23}$/.test(e.id)&&e.id!=='openai'&&unique(e.id)&&!!e.label&&
      Object.hasOwn(pricingOf,e.adapter)&&pricingOf[e.adapter]===e.pricing&&(e.adapter==='ollama')===(e.id==='ollama')&&
      Number.isInteger(e.limit)&&Number.isInteger(e.maxLimit)&&e.limit>=1&&e.limit<=e.maxLimit&&e.maxLimit<=1000&&
      (e.pause===undefined||Number.isInteger(e.pause)&&e.pause>=1&&e.pause<=120)&&(e.adapter!=='openai-compatible'||httpsUrl(e.url))&&e.models.length>0&&
      e.models.every(m=>unique(m.id)&&!!m.label&&!!m.name&&!!m.about.uk&&!!m.about.en&&modelLevels.includes(m.level)&&m.tasks.length>0&&m.tasks.every(t=>Object.hasOwn(aiTasks,t))&&
        (e.adapter==='ollama'||m.id.startsWith(e.id+'/')&&/^[\w.-]+(?:\/[\w.-]+)*(?::free)?$/.test(m.id)));
    if(!valid)throw Error('Invalid free engine entry: '+e.id);
  }
}
const settingsOf=(id: string)=>{
  const name=id.toUpperCase();
  return {key:'STUDIO_'+name+'_API_KEY',limit:'STUDIO_FREE_'+name+'_DAILY_LIMIT',
    confirm:id==='gemini'?'STUDIO_GEMINI_UNBILLED_CONFIRMED':'STUDIO_'+name+'_FREE_PLAN_CONFIRMED'};
};
const emailKey=(value: unknown)=>{
  if(typeof value!=='string')return null;
  const email=value.trim().normalize('NFKC').toLowerCase();
  return email.length<=254&&/^[^\s@\x00-\x1f\x7f]+@[^\s@.\x00-\x1f\x7f]+(?:\.[^\s@.\x00-\x1f\x7f]+)+$/.test(email)?email:null;
};
const integerLimit=(raw: unknown,maximum: number)=>typeof raw==='string'&&/^[1-9]\d{0,3}$/.test(raw)&&+raw<=maximum?+raw:0;
const validKey=(value: unknown)=>typeof value==='string'&&value.length>=8&&value.length<=512&&/^[!-~]+$/.test(value);
export function freePolicy(env: NodeJS.ProcessEnv={},catalogue: readonly FreeEngineEntry[]=freeEngines) {
  if(env.STUDIO_AI_PROVIDER!=='free'||![undefined,'0'].includes(env.STUDIO_FREE_DISABLED)||
     env.STUDIO_HTTPS_ORIGIN)return null; // deliberately local-only until a separate hosting review
  const mode=env.STUDIO_FREE_ACCESS??'owner', owner=emailKey(env.STUDIO_AI_OWNER_EMAIL);
  if(!['owner','verified-google'].includes(mode)||(mode==='owner'&&!owner))return null;
  const limit=env.STUDIO_FREE_GLOBAL_DAILY_LIMIT===undefined&&mode==='owner'?100:
    integerLimit(env.STUDIO_FREE_GLOBAL_DAILY_LIMIT,1000);
  if(!limit)return null;
  const limits: Record<string,number>={};
  for(const {id,limit: usual,maxLimit} of catalogue){
    const raw=env[settingsOf(id).limit];
    limits[id]=raw===undefined?usual:integerLimit(raw,maxLimit);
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
function chatText(data: Fields,maxBytes: number) {
  if(!Array.isArray(data.choices)||data.choices.length!==1)throw Error();
  const choice=fields(data.choices[0]), msg=fields(choice.message);
  if(data.error||data.refusal||
    choice.finish_reason!=='stop'||msg?.role!=='assistant'||msg.refusal||hasUnexpected(msg.tool_calls)||
    hasUnexpected(msg.function_call)||hasUnexpected(msg.executed_tools)||hasUnexpected(choice.executed_tools)||
    typeof msg.content!=='string'||!msg.content.trim()||Buffer.byteLength(msg.content)>maxBytes)throw Error();
  return msg.content;
}
async function readJson(response: Response,cap: number) {
  const declared=response.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>cap)){
    try{await response.body!.cancel();}catch{}throw Error();
  }
  let bytes=0;const chunks=[];
  for await(const chunk of response.body!){
    bytes+=chunk.length;if(bytes>cap)throw Error();
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;
}
// Groq answers 400 when the model slipped in the schema, and sends what the model wrote. The plan often needs
// only a small repair, see plan-repair.ts. It is as untrusted as any other answer and gets the same checks.
class Slip extends Error {
  readonly answer: string;
  constructor(answer: string) { super(); this.answer=answer; }
}
async function jsonResponse(send: typeof fetch,url: string,key: string,body: object,signal: AbortSignal,cap: number,gemini=false) {
  const response=await send(url,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal,
    headers:{'Content-Type':'application/json',Accept:'application/json',
      ...(gemini?{'x-goog-api-key':key}:{Authorization:'Bearer '+key})},
    body:JSON.stringify(body)});
  const readable=!response.redirected&&(!response.url||response.url===url)&&!!response.body&&
    /^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'');
  if(readable&&response.status===400){
    const {code,failed_generation:answer}=fields(fields(await readJson(response,cap)).error);
    if(code==='json_validate_failed'&&typeof answer==='string'&&answer.trim())throw new Slip(answer);
    throw Error();
  }
  if(!readable||response.status!==200){
    try{await response.body?.cancel();}catch{}
    // The service is well, only the limit of the minute is reached. The user can wait. A longer wait is a limit of the day.
    const wait=Number(response.headers.get('retry-after')||NaN);
    throw response.status===429?Object.assign(Error(),{busy:true,...(wait>=0&&wait<=90?{retry:Math.max(1,Math.ceil(wait))}:{})}):Error();
  }
  return readJson(response,cap);
}
const costZero=(d: unknown): d is Fields=>{
  if(!d || typeof d!=='object' || !('usage' in d))return false;
  const usage=d.usage as Fields | undefined;
  return usage?.cost===0&&usage.is_byok!==true&&
  (!usage.cost_details||Object.values(usage.cost_details).every(v=>v==null||v===0));
};
const safeFreeResult=(id: unknown)=>id==='openrouter/free'||typeof id==='string'&&/^[\w.-]+\/[\w.:-]+:free$/.test(id);

type Call = {
  engine: FreeEngineEntry; key: string; model: string; native: string; task: Task;
  system: string; input: string; schema: unknown; strict: boolean; signal: AbortSignal; effort?: Effort;
};

export function freeProvider(env: NodeJS.ProcessEnv,{send=globalThis.fetch,local,protocol,catalogue=freeEngines}: Options={}) {
  checkCatalogue(catalogue);
  const policy=freePolicy(env,catalogue);
  if(!policy||!protocol)return null;
  const models=modelInfo(catalogue);
  const engineOf=(id: string)=>catalogue.find(e=>e.id===id)!;
  const known=(id: unknown)=>models.find(m=>m.id===id);
  let costStop=false;
  function reason({id,label,adapter}: FreeEngineEntry) {
    if(adapter==='ollama')return local?'':'Ollama not reachable or no approved local Qwen models installed.';
    const names=settingsOf(id);
    if(!validKey(env[names.key]))return 'API key not configured.';
    if(adapter==='openrouter')return costStop?'OpenRouter zero-cost verification failed. Restart after checking the account.':'';
    if(env[names.confirm]!=='1')return adapter==='gemini'?'Unbilled Gemini project confirmation required.':
      'Free '+label+' account confirmation required.';
    return '';
  }
  async function localModels(){
    try{return local?await local.installed():[];}catch{return [];}
  }
  async function available(id: string){
    const model=known(id);
    return !!model&&!reason(engineOf(model.provider))&&(model.external||(await localModels()).includes(id));
  }
  async function engines(){
    const installed=await localModels();
    return catalogue.map(engine=>{
      let why=reason(engine);
      const ready=why?[]:models.filter(m=>m.provider===engine.id&&(m.external||installed.includes(m.id)));
      if(!ready.length&&!why)why='Ollama not reachable or no approved local Qwen models installed.';
      return {id:engine.id,label:engine.label,available:!!ready.length,reason:why,models:ready};
    });
  }

  const chatBody=({native,task,system,input,schema,strict}: Call)=>({
    model:native,messages:[{role:'system',content:system},{role:'user',content:input}],stream:false,temperature:aiTasks[task].temperature,
    response_format:{type:'json_schema',json_schema:{name:'studio_'+task,strict,schema}},
  });
  const adapters: Record<string,(call: Call)=>Promise<string>>={
    async openrouter(call){
      const {key,model,task,signal}=call,native=model==='openrouter/free'?model:call.native;
      const data=await jsonResponse(send,'https://openrouter.ai/api/v1/chat/completions',key,{
        ...chatBody({...call,native}),max_tokens:aiTasks[task].maxTokens,
        provider:{allow_fallbacks:false,require_parameters:true,
          data_collection:'deny',max_price:{prompt:0,completion:0,request:0,image:0}},
      },signal,responseLimit(task));
      // Free router may return the actual selected free variant. Never silently
      // accept a paid model or an absent/nonzero/unverified cost field.
      if(!costZero(data)||!safeFreeResult(data.model)||model!=='openrouter/free'&&data.model!==native){costStop=true;throw Error();}
      return chatText(data,aiTasks[task].maxBytes);
    },
    // Do not send tool, browsing, code-execution, batch or other paid product parameters.
    async 'openai-compatible'(call){
      const {engine,key,native,task,signal}=call;
      let data: Fields;
      try{
        data=fields(await jsonResponse(send,engine.url!,key,{
          ...engine.body,...(engine.body?.reasoning_effort&&call.effort?{reasoning_effort:call.effort}:{}),...chatBody(call),[engine.tokenField??'max_completion_tokens']:aiTasks[task].maxTokens,
        },signal,responseLimit(task)));
      }catch(e){
        if(e instanceof Slip&&Buffer.byteLength(e.answer)<=aiTasks[task].maxBytes)return e.answer;
        throw e;
      }
      if(data.model!==native)throw Error();
      return chatText(data,aiTasks[task].maxBytes);
    },
    // Dedicated unbilled Gemini Developer API project, no search/grounding,
    // cache, tools, images, audio, batches, files or stateful interaction IDs.
    async gemini({key,native,task,system,input,schema,signal}){
      const {maxTokens,maxBytes,temperature}=aiTasks[task];
      const data=fields(await jsonResponse(send,
        `https://generativelanguage.googleapis.com/v1beta/models/${native}:generateContent`,
        key,{systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:input}]}],
          generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema,maxOutputTokens:maxTokens,temperature},
          tools:[]},signal,responseLimit(task),true));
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
      if(output.length!==1||typeof output[0].text!=='string'||!output[0].text.trim()||Buffer.byteLength(output[0].text)>maxBytes)throw Error();
      return output[0].text;
    },
  };

  async function run(request: FreeRequest) {
    const {model,prompt,original=false,actions=false,signal=AbortSignal.timeout(30000)}=request;
    const m=known(model),task=taskOf(request);
    if(!m||typeof prompt!=='string'||!prompt.trim()||prompt.length>400||
        original&&actions||!m.tasks.includes(task)||!(await available(model)))throw Error();
    if(!m.external)return local!({...request,signal});
    const engine=engineOf(m.provider),outline=engine.outline?protocol!.outlines?.[task]:undefined;
    const schema=outline?.schema??protocol!.schemas[task],instructions=protocol!.instructions[task];
    if(!schema||!instructions)throw Error();
    const input=inputOf(request),system=systemOf(request,instructions+(outline?.rules??''))+(protocol!.ending?.[task]?.(prompt)??'');
    if(Buffer.byteLength(input)>aiTasks[task].inputBytes)throw Error();
    return adapters[engine.adapter]({engine,key:env[settingsOf(engine.id).key]!,model,
      native:model.slice(engine.id.length+1),task,system,input,schema,strict:!outline,signal,effort:request.effort});
  }
  return Object.assign(run,{free:true,policy,catalogue,known,available,engines});
}
