import { randomUUID } from 'node:crypto';
import {validMasterTone,validMasterMetrics,masterTargets} from '../src/mix-plan.mjs';
import { check, text } from './projects.ts';
import { configuredProvider,openaiPolicy,verifiedOpenaiUser } from './provider.ts';
import { freePolicy,verifiedFreeUser } from './free-providers.ts';
import { safeBrief } from './brief.ts';
import { repairAssistant, validateAssistant } from './assistant-protocol.ts';
import { assistantSnapshot } from '../src/core/song-snapshot.ts';
import { actionSnapshot, repairActions, validateActions } from './action-protocol.ts';
import { repairBeat, repairBlueprint, repairMix, repairParts } from './plan-repair.ts';
import { partContext, partEffort, validatePartRequest, validateParts } from './part-protocol.ts';
import type { PartRequest } from './part-protocol.ts';
import { beatContext, beatEffort, validateBeat, validateBeatRequest } from './beat-protocol.ts';
import type { BeatRequest } from './beat-protocol.ts';
import { referenceName, references } from './reference.ts';
import { talkLimits, talkPlaceExists, validTalk } from './talk-protocol.ts';
import { aiTasks, freeEngines, modelLevels, mixModels, qwenModels, mixSnapshot, talkConsent, validateMix, validateBlueprint } from '../src/mix-plan.mjs';

import type { DatabaseSync } from 'node:sqlite';
import { inputOf } from './free-providers.ts';
import type { FreeRequest, Task, freeProvider } from './free-providers.ts';
import type { Project } from '../src/core/project.d.ts';

type User = {id:number; email:string; google:string|null};
type FreeEngine = NonNullable<ReturnType<typeof freeProvider>>;
type Provider = ((input:FreeRequest)=>Promise<unknown>) & {
  installed?: () => Promise<string[]>;
  openaiModels?: readonly string[];
} & Partial<Pick<FreeEngine,'free'|'policy'|'catalogue'|'engines'|'available'|'known'>>;
export type AssistantOptions = {
  db: DatabaseSync; clock: () => number; daily: number; env?: NodeJS.ProcessEnv;
  provider?: Provider|null; timeout?: number;
  // The network of the lookup in Wikipedia. Tests give their own.
  lookup?: typeof fetch;
};
type Preview = {
  task:PlanTask; hash:string; owner:number; id:string;
  version:number; json:string; until:number; part?:PartRequest;
  // The conversation that was sent, as JSON. It is approved together with the plan.
  talk?:string;
};

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const stale = 'Проєкт змінився. Підготуйте новий план.';
const day = 86400000;

// One entry per task that returns a plan for a project: small repairs of the answer, its strict check and what the model gets.
// The routes /api/<task> and /api/<task>/approve are listed in main.ts.
type PlanTask = Exclude<Task,'mastering'|'beat'>;
const planTasks: Record<PlanTask,{repair:(plan:unknown,project:Project,part?:PartRequest)=>unknown; validate:(plan:any,project:Project,part?:PartRequest)=>unknown; context:(project:Project,part?:PartRequest,talk?:string)=>Partial<FreeRequest>}> = {
  mix:{repair:repairMix,validate:validateMix,context:project=>({metadata:mixSnapshot(project)})},
  blueprint:{repair:repairBlueprint,validate:validateBlueprint,context:()=>({original:true})},
  actions:{repair:repairActions,validate:validateActions,context:project=>({actions:true,metadata:actionSnapshot(project)})},
  assistant:{repair:repairAssistant,validate:validateAssistant,context:project=>({task:'assistant',metadata:assistantSnapshot(project)})},
  parts:{repair:(plan,project,part)=>repairParts(plan,project,part!),validate:validateParts,context:(project,part,talk)=>({task:'parts',metadata:partContext(project,part!,talk?.length),effort:partEffort(part!)})},
};

// The only place that decides which models an account may use. Subscriptions will be read here.
const levelOf = (_user: User) => 'free';
const mayUse = (user: User,model: {level:string}) => modelLevels.indexOf(model.level)<=modelLevels.indexOf(levelOf(user));

export function assistant({db,clock,daily,env={},provider = configuredProvider(env),timeout = 30000,lookup}: AssistantOptions) {
  const find = references({send:lookup,clock});
  const local = !!provider?.installed;
  const paid = provider?.openaiModels;
  const free = provider?.free===true;
  const localTimeout=free&&/^[1-9]\d{3,5}$/.test(env.STUDIO_FREE_LOCAL_TIMEOUT_MS||'')?Math.max(timeout,Math.min(120000,Number(env.STUDIO_FREE_LOCAL_TIMEOUT_MS))):timeout;
  const freeConfig=freePolicy(env,provider?.catalogue??freeEngines);
  const freeConfigured=free&&!!freeConfig&&JSON.stringify(provider.policy)===JSON.stringify(freeConfig);
  const owner = typeof env.STUDIO_AI_OWNER_EMAIL==='string'?env.STUDIO_AI_OWNER_EMAIL.trim().normalize('NFKC').toLowerCase():undefined;
  const policy = openaiPolicy(env);
  const paidConfigured = !!paid && !!policy && JSON.stringify(paid)===JSON.stringify(policy!.models);
  const previews = new Map<string,Preview>();
  db.exec(`CREATE TABLE IF NOT EXISTS google_sessions(
      hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,email TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mix_requests(
      owner INTEGER, request TEXT, started INTEGER, state TEXT, PRIMARY KEY(owner,request));
    CREATE UNIQUE INDEX IF NOT EXISTS single_mix ON mix_requests(owner) WHERE state='pending';
    CREATE INDEX IF NOT EXISTS by_mix_started ON mix_requests(started);
    CREATE TABLE IF NOT EXISTS openai_daily_dispatch(period INTEGER PRIMARY KEY, attempts INTEGER NOT NULL CHECK(attempts>=0));
    CREATE TABLE IF NOT EXISTS free_engine_dispatch(period INTEGER NOT NULL,engine TEXT NOT NULL,
      attempts INTEGER NOT NULL CHECK(attempts>=0),carried INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(period,engine));`);
  // Up to 0.18 the counts were in free_daily_dispatch, which allows only four engine names. It stays as it is.
  // "carried" is what was already taken from it, so a repeated start adds nothing and a return
  // to the old version for some hours is still counted. One statement, so two servers cannot mix.
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='free_daily_dispatch'").get())
    db.exec(`INSERT INTO free_engine_dispatch(period,engine,attempts,carried)
      SELECT period,provider,attempts,attempts FROM free_daily_dispatch WHERE period IS NOT NULL AND provider IS NOT NULL
      ON CONFLICT(period,engine) DO UPDATE SET attempts=attempts+excluded.carried-carried,carried=excluded.carried
        WHERE excluded.carried>carried`);

  const isOwner = (user: User) => !!owner && user.google===owner && user.email===owner;
  function access(user: User) {
    if(free || env.STUDIO_AI_PROVIDER==='free') {
      if(!freeConfigured)return 'Free AI is disabled or not configured.';
      if(!verifiedFreeUser(freeConfig,user))return 'Verified Google access is required.';
      return '';
    }
    if(paid || env.STUDIO_AI_PROVIDER==='openai') {
      if(!paidConfigured) return 'Платний GPT API не налаштовано або вимкнено.';
      if(!verifiedOpenaiUser(policy,user)) return 'GPT доступний лише дозволеним підтвердженим обліковим записам Google.';
      return '';
    }
    const reason = !owner ? 'ШІ вимкнено адміністратором.' :
      !isOwner(user) ? 'ШІ доступний лише власнику через Google.' :
      !provider ? 'Сервіс ШІ не налаштовано або вимкнено.' : '';
    return reason;
  }
  function dispatchStatus(now: number) {
    const period=Math.floor(now/day);
    const attempts=db.prepare('SELECT attempts FROM openai_daily_dispatch WHERE period=?').get(period)?.attempts as number|undefined ?? 0;
    return {sharedRemaining:Math.max(0,policy!.limit-attempts),sharedLimit:policy!.limit,sharedReset:(period+1)*day};
  }
  function freeDispatchStatus(now: number) {
    const period=Math.floor(now/day),reset=(period+1)*day;
    const rows=db.prepare('SELECT engine,attempts FROM free_engine_dispatch WHERE period=?').all(period) as {engine:string; attempts:number}[];
    const used=Object.fromEntries(rows.map(row=>[row.engine,row.attempts]));
    const sharedRemaining=Math.max(0,freeConfig!.limit-rows.reduce((sum,row)=>sum+row.attempts,0));
    const per=Object.fromEntries(Object.entries(freeConfig!.limits).map(([id,limit])=>[id,{limit,remaining:Math.max(0,limit-(used[id]??0)),reset}]));
    return {sharedRemaining,sharedLimit:freeConfig!.limit,sharedReset:reset,per};
  }
  async function status(user: User) {
    const reason = access(user);
    if (reason) return {reason,models:[] as string[],provider:null};
    if(free) {
      const current=await provider!.engines!(),{per,...shared}=freeDispatchStatus(clock());
      const engines=current.map(e=>{
        const quota=per[e.id],exhaustion=!shared.sharedRemaining?'Shared daily dispatch limit reached.':
          !quota.remaining?'Daily provider dispatch limit reached.':'';
        return {...e,...quota,available:e.available&&!exhaustion,
          models:exhaustion?[]:e.models.map(m=>({...m,allowed:mayUse(user,m)})),
          reason:e.reason?isOwner(user)?e.reason:'This engine is not available now.':exhaustion};
      });
      const modelInfo=engines.flatMap(e=>e.models),models=modelInfo.filter(m=>m.allowed).map(m=>m.id);
      return {provider:'free',access:freeConfig!.mode,models,modelInfo,engines,...shared,
        reason:models.length?'':!shared.sharedRemaining?'Shared daily dispatch limit reached.':'No free AI engine is ready.'};
    }
    if (paid) {
      const summary=dispatchStatus(clock()),exhausted=summary.sharedRemaining===0;
      return {reason:exhausted?'Спільний денний ліміт GPT вичерпано.':'',models:exhausted?[]:paid,provider:'openai',
        ...(policy!.mode==='owner'?{}:{access:policy!.mode,...summary})};
    }
    if (!local) return {reason:'',models:mixModels,provider:'compatible'};
    try {
      const models = await provider!.installed!();
      return {provider:'ollama',models,reason:models.length?'':'Ollama: дозволені моделі не встановлено.'};
    } catch {
      return {provider:'ollama',models:[] as string[],reason:'Ollama: список моделей недоступний.'};
    }
  }

  function transaction<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function settle(id:number,request:string,started:number,success:boolean) {
    const changed = db.prepare(`UPDATE mix_requests SET state=?
      WHERE owner=? AND request=? AND state='pending'`).run(success?'done':'failed',id,request);
    if (!success && changed.changes)
      db.prepare('UPDATE users SET spent=spent-1 WHERE id=? AND period=? AND spent>0')
        .run(id,Math.floor(started/day));
    return changed.changes;
  }

  // Recover a reservation left by a terminated process, even at zero balance.
  function recover(id:number,now:number) {
    const pending = db.prepare(`SELECT request,started FROM mix_requests
      WHERE owner=? AND state='pending' AND started<?`) .get(id,now-Math.max(60000,localTimeout+15000)) as {request:string;started:number}|undefined;
    if (pending) return transaction(()=>settle(id,pending.request,pending.started,false));
  }

  function reserve(id:number,request:string,now:number,engine?:string) {
    const period = Math.floor(now/day);
    recover(id,now);
    transaction(()=>{
      db.prepare("DELETE FROM mix_requests WHERE started<? AND state!='pending'").run(now-day);
      const recent = db.prepare('SELECT count(*) n,min(started) first FROM mix_requests WHERE owner=? AND started>?').get(id,now-60000) as {n:number;first:number};
      // The browser waits for these seconds and asks again.
      if (recent.n >= 6) throw Object.assign(new Error('До 6 запитів на хвилину'),{status:429,retry:Math.max(1,Math.min(60,Math.ceil((recent.first+60000-now)/1000)))});
      if(free) {
        check(freeConfigured&&engine!==undefined&&Object.hasOwn(freeConfig!.limits,engine),403,'Free AI is disabled or not configured.');
        const quota=freeDispatchStatus(now);
        check(quota.sharedRemaining>0,429,'Shared daily dispatch limit reached.');
        check(quota.per[engine].remaining>0,429,'Daily provider dispatch limit reached.');
        db.prepare('INSERT OR IGNORE INTO free_engine_dispatch(period,engine,attempts) VALUES(?,?,0)').run(period,engine);
        check(db.prepare('UPDATE free_engine_dispatch SET attempts=attempts+1 WHERE period=? AND engine=? AND attempts<?')
          .run(period,engine,freeConfig!.limits[engine]).changes,429,'Daily provider dispatch limit reached.');
      }
      if(paid) {
        // Count each successfully reserved dispatch up front in the SAME write
        // transaction as the user credit. Never refund this shared budget on
        // errors, timeouts, abandoned requests or invalid model output.
        check(paidConfigured,403,'Платний GPT API вимкнено.');
        db.prepare('INSERT OR IGNORE INTO openai_daily_dispatch(period,attempts) VALUES(?,0)').run(period);
        const allocated=db.prepare('UPDATE openai_daily_dispatch SET attempts=attempts+1 WHERE period=? AND attempts<?')
          .run(period,policy!.limit).changes;
        check(allocated,429,'Спільний денний ліміт GPT вичерпано.');
      }
      check(db.prepare("INSERT OR IGNORE INTO mix_requests VALUES(?,?,?,'pending')").run(id,request,now).changes,
        409,'Повторний або паралельний запит');
      check(db.prepare(`UPDATE users SET spent=CASE WHEN period=? THEN spent+1 ELSE 1 END,period=?
        WHERE id=? AND ? > CASE WHEN period=? THEN spent ELSE 0 END`).run(period,period,id,daily,period).changes,
        429,'Кредити на сьогодні вичерпано');
    });
  }

  const permit = (user:User,model:{level:string}|null|undefined) =>
    check(!free||!!model&&mayUse(user,model),403,'Ця модель недоступна на вашому рівні доступу. Оберіть іншу модель.');
  // One answer of the model. The caller gives the credit back when it throws.
  async function ask(input:FreeRequest,maxBytes:number,wait:number): Promise<unknown> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise((_,reject)=>{
        timer = setTimeout(()=>{ controller.abort(); reject(Error()); },wait);
      });
      const raw = await Promise.race([deadline,provider!({...input,signal:controller.signal})]);
      if (typeof raw !== 'string' || Buffer.byteLength(raw)>maxBytes) throw Error();
      return JSON.parse(raw);
    } catch (e) {
      const {busy,retry} = (e ?? {}) as {busy?:boolean; retry?:number};
      if (busy) {
        // The service did no work, so a refused request does not count against the limit of the day either.
        const engine = provider!.known?.(input.model)?.provider;
        if (free && engine) db.prepare('UPDATE free_engine_dispatch SET attempts=attempts-1 WHERE period=? AND engine=? AND attempts>0').run(Math.floor(clock()/day),engine);
        throw Object.assign(new Error('Сервіс ШІ просить зачекати: забагато запитів за хвилину. Спробуйте через хвилину. Кредит повернено.'),{status:429,retry});
      }
      check(false,controller.signal.aborted?504:502,controller.signal.aborted?
        'Час очікування минув. Кредит повернено.':'Сервіс не надав план. Кредит повернено.');
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  // Two parts of a new beat. It reads no project and changes none: the browser saves the finished beat as a new project,
  // after the user has heard it. So there is no version to compare and nothing to approve here.
  async function beat(user:User,body:Record<string,unknown>,session:()=>User|undefined) {
    const {model,prompt,request,consent} = body, choice = free?provider!.known!(model):null;
    check(free,403,'Цей сервіс не пише цілий біт. Оберіть іншу модель.');
    check(choice && Object.keys(body).length===5 && consent===(choice.external?aiTasks.beat.consent.external:aiTasks.beat.consent.local) &&
      uuid(request) && typeof prompt==='string' && text(prompt,400) && safeBrief(prompt),
      400,'Потрібні модель, згода та короткий запит без посилань, адрес і файлів.');
    permit(user,choice);
    check(choice.tasks.includes('beat'),400,'Selected free model does not support this task.');
    let job: BeatRequest;
    try { job = validateBeatRequest(body.beat); }
    catch(e) { check(false,400,(e as Error).message); }
    check(await provider!.available!(choice.id),503,'Selected free AI engine is unavailable.');
    const current = () => {
      const now = session();
      check(now?.id===user.id,401);
      check(!access(now),403,'Verified Google access is required.');
      return now;
    };
    permit(current(),choice);
    const now = clock();
    reserve(user.id,request,now,choice.provider);
    let success = false;
    try {
      const raw = await ask({task:'beat',model:choice.id,prompt,metadata:beatContext(job),effort:beatEffort(job)},aiTasks.beat.maxBytes,timeout);
      current();
      let parts;
      try { ({parts} = validateBeat(repairBeat(raw,job),job)); }
      catch { check(false,502,'Модель надіслала партії, які не можна прочитати. Кредит повернено.'); }
      success = !!transaction(()=>settle(user.id,request,now,true));
      check(success,409);
      return {model:choice.id,parts};
    } finally {
      if (!success) transaction(()=>settle(user.id,request,now,false));
    }
  }
  // Facts for the beat, once before the first request to the model. No credit, no model.
  async function reference(user:User,body:Record<string,unknown>,session:()=>User|undefined) {
    check(free,403,'Цей сервіс не пише цілий біт. Оберіть іншу модель.');
    check(Object.keys(body).length===2 && body.consent===aiTasks.beat.consent.external,400,'Потрібна згода на пошук у Вікіпедії.');
    const found = await find(user.id,body.name);
    check(session()?.id===user.id,401);
    return {found};
  }
  async function route(path:string,input:unknown,session:()=>User|undefined,hash:string) {
    const user = session();
    check(user && !access(user),403,'ШІ недоступний для цього сеансу');
    check(input!==null && typeof input==='object');
    const body = input as Record<string,unknown>;
    if(path==='/api/mastering'){
      check((free||local)&&!paid&&Object.keys(body).length===5&&typeof body.model==='string'&&body.model===qwenModels[1]&&
        uuid(body.request)&&body.consent===aiTasks.mastering.consent.local&&typeof body.target==='string'&&Object.hasOwn(masterTargets,body.target)&&validMasterMetrics(body.metrics),400);
      if(free)permit(user,provider!.known!(body.model));
      const models=await status(user);
      check(models.models.includes(body.model)&&(!free||provider!.known!(body.model)?.provider==='ollama'),503,'Local Qwen 4B is unavailable.');
      check(session()?.id===user.id,401);
      const now=clock();reserve(user.id,body.request,now,free?'ollama':undefined);
      const controller=new AbortController();let timer: ReturnType<typeof setTimeout> | undefined,success=false;
      try{
        const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error());},localTimeout);});
        let plan: unknown;try{
          const raw=await Promise.race([deadline,provider!({model:body.model,prompt:'Target '+body.target+' '+masterTargets[body.target as keyof typeof masterTargets]+' LUFS',metadata:body.metrics,mastering:true,signal:controller.signal})]);
          if(typeof raw!=='string'||Buffer.byteLength(raw)>aiTasks.mastering.maxBytes)throw Error();
          plan=JSON.parse(raw);if(!validMasterTone(plan))throw Error();
        }catch{check(false,502,'Local mastering model failed. Credit returned.');}
        check(session()?.id===user.id&&!access(session()!),401);
        success=!!transaction(()=>settle(user.id,body.request as string,now,true));
        check(success,409);return {model:body.model,plan};
      }finally{clearTimeout(timer);controller.abort();if(!success)transaction(()=>settle(user.id,body.request as string,now,false));}
    }
    if(path==='/api/beat')return beat(user,body,session);
    if(path==='/api/reference')return reference(user,body,session);
    const task = path.split('/')[2] as PlanTask;
    check(Object.hasOwn(planTasks,task),404);
    const original = task==='blueprint';
    const {repair,validate,context} = planTasks[task], {consent,maxBytes} = aiTasks[task];
    check(!original || local || paid || free,403,'Цей сервіс не підтримує план аранжування');
    check(task==='mix' || paid || local || free,403,'GPT API для команд не підключено');
    let now = clock();
    for (const [k,v] of previews) if (v.until <= now) previews.delete(k);
    const read = () => {
      const row = db.prepare('SELECT data,version FROM projects WHERE owner=? AND id=?').get(user.id,body.id as string);
      check(row,404,'Проєкт недоступний');
      check(row.version === body.version,409,stale);
      return JSON.parse(row.data as string);
    };
    check(uuid(body.id) && typeof body.version==='number' && Number.isSafeInteger(body.version));
    // The last requests and the chosen place are optional. Without them everything is as before.
    const talks = Object.hasOwn(body,'context'), talk = talks ? JSON.stringify(body.context) : undefined;
    if (path.endsWith('/approve')) {
      check(Object.keys(body).length === (talks?5:4) && uuid(body.token));
      const preview = previews.get(body.token);
      check(preview?.hash === hash && preview.owner===user.id && preview.task===task && preview.id === body.id && preview.version === body.version &&
        JSON.stringify(body.plan) === preview.json && talk === preview.talk,409,stale);
      validate(body.plan,read(),preview.part);
      previews.delete(body.token);
      return {plan:body.plan};
    }
    const choice=free?provider!.known!(body.model):null;
    const agreed=free&&choice?.external?consent.external:paid?consent.paid:consent.local;
    check(typeof body.model==='string' && typeof body.prompt==='string' && Object.keys(body).length === (task==='parts'?7:6)+(talks?1:0) && body.consent === (talks?talkConsent(agreed):agreed) &&
      (free?!!choice:(paid ?? (!local?mixModels:task==='parts'||task==='assistant'?[qwenModels[1]]:qwenModels)).includes(body.model)) &&
      uuid(body.request) && text(body.prompt,400) && safeBrief(body.prompt),
      400,'Потрібні модель, згода та короткий запит без посилань, адрес і файлів.');
    const conversation = talks ? body.context : undefined;
    check(conversation===undefined || validTalk(conversation,task),400,'Попередні запити не вдалося прочитати. Очистіть чат і надішліть ще раз.');
    permit(user,choice);
    const project = read();
    let part: PartRequest | undefined;
    if (task==='parts') {
      try { part = validatePartRequest(project,body.part); }
      catch(e) { check(false,400,(e as Error).message); }
    }
    check(!conversation?.target || talkPlaceExists(project,conversation.target),400,'Вибраної доріжки або тактів уже немає чи доріжку заблоковано. Виберіть інше місце.');
    const sent = {...context(project,part,talk),...(conversation?{context:conversation}:{})};
    check(!conversation?.previous || inputOf({model:body.model,prompt:body.prompt,...sent}).length<=talkLimits.input,
      400,'Проєкт завеликий, щоб надсилати ще й попередні запити. Очистіть чат і надішліть ще раз.');
    check(task!=='mix' || mixSnapshot(project).tracks.length,409,'Усі доріжки захищено');
    if(free) {
      check(choice!.tasks.includes(task),400,'Selected free model does not support this task.');
      check(await provider!.available!(body.model),503,'Selected free AI engine is unavailable.');
      const current=session();check(current?.id===user.id,401);check(!access(current),403,'Verified Google access is required.');
      permit(current,choice);
    }
    if (local) {
      check((await status(user)).models.includes(body.model),503,'Модель Ollama недоступна');
      check(session()?.id===user.id,401);
    }
    now=clock();
    reserve(user.id,body.request,now,choice?.provider);
    let success = false;
    try {
      let plan = await ask({model:body.model,prompt:body.prompt,...sent},maxBytes,choice?.provider==='ollama'?localTimeout:timeout);
      const current=session();
      check(current?.id === user.id,401);
      check(!access(current),403,'GPT недоступний для цього сеансу.');
      const x = read();
      // The name for Wikipedia comes with the plan but is not a part of it.
      let article = '';
      if (original && plan && typeof plan==='object' && 'article' in plan) {
        const {article:named,...rest} = plan;
        article = referenceName(named);
        plan = rest;
      }
      try { plan = repair(plan,x,part); validate(plan,x,part); }
      catch { check(false,502,'Неприпустимі зміни. Кредит повернено.'); }
      const token = randomUUID();
      check(transaction(()=>settle(user.id,body.request as string,now,true)),409,stale);
      success = true;
      previews.set(token,{task,part,talk,hash,owner:user.id,id:body.id,version:body.version,json:JSON.stringify(plan),until:clock()+300000});
      return {token,plan,model:body.model,...(article?{article}:{})};
    } finally {
      if (!success) transaction(()=>settle(user.id,body.request as string,now,false));
    }
  }
  return {status,route,recover,isOwner};
}
