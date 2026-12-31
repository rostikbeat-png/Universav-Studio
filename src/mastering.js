import { localDesk } from './account.js';
import { audioTools } from './audio-tools.js';
import { audible, bounce, context, silencePreview, stop } from './audio.js';
import { language, tr } from './i18n.js';
import { commit, rec } from './io.js';
import { mixMaster } from './mix-master.js';
import { $, copy, limiter } from './music.js';
import { audibleGains, finalLimit, genreCurve, masterModelSchema, masterTargets, masteringMetrics, masteringRule,
  matchGains, projectSecs, qwenModels, roundMasterValue, toneBands, validMasterMetrics, validMasterProcessing,
  validMasterTone } from './offline-core.ts';
import { documentStore, editorNavigation, hosted } from './state.js';
import { notify } from './ui.js';

// Full-mix local mastering: tone, loudness and the smooth limiter. No audio or names are sent to any model.
const mastering=(()=>{
 const cap=(n,a,b)=>Math.max(a,Math.min(b,n)),
   round=roundMasterValue;
 // Highest sample peak of the master. It leaves room for the curve between the samples, which the limiter does not see.
 const CEILING=-2.5;
 // How many dB of the peaks the limiter may take for each target.
 const squeeze={stream:6,dynamic:3,punch:9};
 let pending=null,busy=false,ticket=0,source=null,chosen='stream',engine='rules',
   // What the tone is compared with: the genre curve, a reference file or only the careful rules.
   match='genre',amount=.6,reference=null;
 const noSignal=()=>Error(tr("Немає чутного сигналу для мастерингу."));
 const metrics=b=>masteringMetrics(b,noSignal), rule=masteringRule;
 function valid(s){const project=documentStore.project;return s&&documentStore.active&&project&&project.id===s.id&&documentStore.revision===s.rev&&JSON.stringify(project)===s.signature&&rec?.state!=='recording'&&editorNavigation.tab==='studio';}
 function guard(s,i){if(i!==ticket||!valid(s))throw Error(tr("Проєкт змінився. Повтори аналіз."));}
 function stopAudition(){if(source){try{source.stop();}catch{}source=null;}}
 function cancel(){ticket++;pending=null;busy=false;stopAudition();}
 function profileReady(){const ai=hosted&&localDesk?.profile()?.ai;return ai&&['free','ollama'].includes(ai.provider)&&ai.models.includes(qwenModels[1]);}
 function controls(){
   return {chosen,engine,busy,targets:masterTargets,available:!!profileReady(),
     enabled:documentStore.project.master.processing?.enabled,cancelLabel:language==='en'?'Cancel':'Скасувати',
     match,amount,reference:reference&&{name:reference.name,lufs:reference.lufs,peak:reference.peak}};
 }
 // Audio buffers and the project signature never enter the view.
 function report(){
   if(!pending||!valid(pending.s))return null;
   const {plan,model,before,after,basePeak,gains,compared,cut}=pending;
   return {plan,model,before,after,gains,compared,cut,ceiling:CEILING,overloaded:basePeak>-.1,target:masterTargets[plan.target],
     limits:masterModelSchema.properties};
 }
 function paint(){ $('masteringContent')?.refresh(); }
 // The Master step opens with the target the project already has.
 function reset(){cancel();if(documentStore.project.master.processing)chosen=documentStore.project.master.processing.target;engine='rules';}
 async function setReference(file){
   if(!file)return;
   if(file.size>180e6)throw Error('180 MB max');
   cancel();busy=true;const i=ticket;paint();
   try{
     const sound=await context().decodeAudioData(await file.arrayBuffer());
     if(sound.duration>600)throw Error(tr("Референс має бути до 10 хвилин."));
     const b=await audioTools.standardSignal(sound,sound.length),{lufs,peak}=metrics(b),bands=toneBands(b);
     if(i!==ticket)return;
     reference={name:file.name,lufs,peak,bands};match='reference';
   }finally{if(i===ticket){busy=false;paint();}}
 }
 // The curve to match, null for the careful rules only.
 function wanted(){
   if(match==='genre')return {genre:mixMaster.genre(),bands:genreCurve(mixMaster.genre())};
   if(match!=='reference')return null;
   if(!reference)throw Error(tr("Виберіть файл референсу."));
   return {name:reference.name,bands:reference.bands};
 }
 async function run(manual=null){
   if(busy||!documentStore.active||editorNavigation.tab!=='studio'||rec?.state==='recording')return;
   cancel();const project=documentStore.project,i=++ticket,s={id:project.id,rev:documentStore.revision,signature:JSON.stringify(project)},x=copy(project),target=chosen,mode=manual?'manual':engine;busy=true;paint();
   try{
     if(projectSecs(x)>600||x.tracks.reduce((n,t)=>n+t.notes.length,0)>50000)throw Error(tr("Для локального мастерингу максимум 10 хвилин і 50 000 подій."));
     if(!x.tracks.some(t=>audible(x,t)&&t.vol>0&&t.notes.length))throw noSignal();
     stop(false);const beforeBuffer=await bounce(x);guard(s,i);const before=metrics(beforeBuffer);
     // The previous master is taken away first, so a repeat replaces it and never adds up.
     delete x.master.processing;x.master.rack=x.master.rack.filter(f=>!(f.auto&&f.id==='eq8'));
     const curve=mode==='qwen'?null:wanted();
     let raw=await bounce(x,-1,true);guard(s,i);const base=metrics(raw),bands=curve&&toneBands(raw);raw=null;
     const gains=curve&&bands?matchGains(bands,curve.bands,amount):null;
     let tone=rule(base,target),model=tr("Локальний автоматичний");
     // The equalizer below already moves the tone.
     if(gains)tone={...tone,low:0,mid:0,high:0};
     if(manual){if(!validMasterTone(manual))throw Error(tr("Некоректні параметри"));tone=manual;model=tr("Ручне коригування");}
     if(mode==='qwen'){
       if(!profileReady()||!validMasterMetrics(base))throw Error(tr("Модель або показники недоступні; обери локальний режим."));
       const res=await localDesk.api('mastering','POST',{model:qwenModels[1],request:crypto.randomUUID(),consent:true,target,metrics:base});
       guard(s,i);if(!validMasterTone(res.plan)||res.model!==qwenModels[1])throw Error('Invalid local model result');
       tone=res.plan;model=res.model;localDesk.refresh().catch(()=>{});
     }
     if(base.peak>-.1||base.crest<7){tone={...tone,ratio:1};}
     const plan={...tone,gain:0,enabled:true,target};x.master.processing=plan;
     // The last smooth limiter of the master is the output stage, see limiter.ts. There is always exactly one.
     if(!finalLimit(x.master.rack))x.master.rack.push(limiter());
     const last=finalLimit(x.master.rack);last.v=Math.floor(1000*10**(CEILING/20))/1000;
     if(gains&&audibleGains(gains))x.master.rack.splice(x.master.rack.indexOf(last),0,{id:'eq8',v:0,on:true,auto:true,gains});
     let probe=await bounce(x,-1,true);guard(s,i);const measured=metrics(probe);probe=null;
     // Louder only while the limiter takes a reasonable part of the peaks.
     const most=Math.min(CEILING-measured.peak+squeeze[target],8);
     plan.gain=round(cap(masterTargets[target]-measured.lufs,-36,most));
     let afterBuffer=await bounce(x);guard(s,i);let after=metrics(afterBuffer);
     // Compression and the limiter change the loudness, so the gain is corrected by the measured difference.
     for(let k=0;k<2&&Math.abs(masterTargets[target]-after.lufs)>.2;k++){
       const gain=round(cap(plan.gain+masterTargets[target]-after.lufs,-36,most));
       if(Math.abs(gain-plan.gain)<.1)break;
       plan.gain=gain;afterBuffer=await bounce(x);guard(s,i);after=metrics(afterBuffer);
     }
     if(after.peak>CEILING||!validMasterProcessing(plan))throw Error(tr("Безпечний рівень не досягнуто; зменш фейдери міксу."));
     const cut=round(Math.max(0,measured.peak+plan.gain-CEILING));
     pending={s,plan:copy(plan),rack:copy(x.master.rack),model,before,after,beforeBuffer,afterBuffer,basePeak:base.peak,
       gains:gains&&audibleGains(gains)?gains:null,compared:curve&&{genre:curve.genre,name:curve.name},cut};
   }finally{if(i===ticket){busy=false;paint();}}
 }
 async function refine(tone){
   if(!pending||!valid(pending.s))return;
   if(!validMasterTone(tone))throw Error(tr("Перевір межі параметрів."));
   return run(tone);
 }
 // Both variants play at the loudness of the quieter one, otherwise the louder one always seems better.
 function listen(buffer,lufs,quieter){
   stop(false);stopAudition();silencePreview();
   const c=context(),s=c.createBufferSource(),g=c.createGain();
   s.buffer=buffer;g.gain.value=.65*Math.min(1,10**((quieter-lufs)/20));
   s.connect(g).connect(c.destination);s.start();source=s;
 }
 function audition(after){
   const m=pending;
   if(!m||!valid(m.s))return;
   listen(after?m.afterBuffer:m.beforeBuffer,after?m.after.lufs:m.before.lufs,Math.min(m.before.lufs,m.after.lufs));
 }
 function apply(tone){
   const m=pending;
   if(!m||!valid(m.s))return notify(tr("Проєкт змінився."));
   if(!validMasterTone(tone)||Object.keys(tone).some(key=>tone[key]!==m.plan[key]))
     return notify(tr("Спочатку перерахуй параметри."));
   cancel();commit(tr("Мастеринг"),()=>{const master=documentStore.project.master;master.processing=copy(m.plan);master.rack=copy(m.rack);});$('modal').close();
 }
 function toggle(){if(!documentStore.project.master.processing)return;cancel();commit(tr("Обхід мастерингу"),()=>{
   const {processing,rack}=documentStore.project.master;
   processing.enabled=!processing.enabled;
   for(const f of rack)if(f.auto&&f.id==='eq8')f.on=processing.enabled;
 });paint();}
 return {reset,controls,listen,setReference,setMatch:v=>{cancel();match=v;paint();},setAmount:v=>{cancel();amount=v;paint();},report,paint,run,refine,apply,cancel,audition,stop:stopAudition,toggle,metrics,rule,setTarget:v=>{cancel();chosen=v;paint();},setEngine:v=>{cancel();engine=v;paint();}};
})();

export { mastering };
