import { localDesk } from './account.js';
import { audible, bounce, context, silencePreview, stop } from './audio.js';
import { language, tr } from './i18n.js';
import { commit, rec } from './io.js';
import { $, copy } from './music.js';
import { masterModelSchema, masterTargets, masteringMetrics, masteringRule, projectSecs, qwenModels,
  roundMasterValue, validMasterMetrics, validMasterProcessing, validMasterTone } from './offline-core.ts';
import { documentStore, editorNavigation, hosted } from './state.js';
import { modal, notify } from './ui.js';

// Full-mix local mastering. No audio or names are sent to any model.
const mastering=(()=>{
 const cap=(n,a,b)=>Math.max(a,Math.min(b,n)),
   round=roundMasterValue;
 let pending=null,busy=false,ticket=0,source=null,chosen='stream',engine='rules';
 const noSignal=()=>Error(tr("Немає чутного сигналу для мастерингу."));
 const metrics=b=>masteringMetrics(b,noSignal), rule=masteringRule;
 function valid(s){const project=documentStore.project;return s&&documentStore.active&&project&&project.id===s.id&&documentStore.revision===s.rev&&JSON.stringify(project)===s.signature&&rec?.state!=='recording'&&editorNavigation.tab==='studio';}
 function guard(s,i){if(i!==ticket||!valid(s))throw Error(tr("Проєкт змінився. Повтори аналіз."));}
 function stopAudition(){if(source){try{source.stop();}catch{}source=null;}}
 function cancel(){ticket++;pending=null;busy=false;stopAudition();}
 function profileReady(){const ai=hosted&&localDesk?.profile()?.ai;return ai&&['free','ollama'].includes(ai.provider)&&ai.models.includes(qwenModels[1]);}
 function controls(){
   return {chosen,engine,busy,targets:masterTargets,available:!!profileReady(),
     enabled:documentStore.project.master.processing?.enabled,cancelLabel:language==='en'?'Cancel':'Скасувати'};
 }
 // Audio buffers and the project signature never enter the view.
 function report(){
   if(!pending||!valid(pending.s))return null;
   const {plan,model,before,after,basePeak}=pending;
   return {plan,model,before,after,overloaded:basePeak>-.1,target:masterTargets[plan.target],
     limits:masterModelSchema.properties};
 }
 function paint(){ $('masteringContent')?.refresh(); }
 // The dialog host is reused. A queued close may belong to the previous opening.
 function onClose(){
   const dialog=$('modal');
   if(dialog.open&&$('masteringContent'))return;
   dialog.removeEventListener('close',onClose);
   cancel();
 }
 function open(){if(!documentStore.active||editorNavigation.tab!=='studio')return;cancel();if(documentStore.project.master.processing)chosen=documentStore.project.master.processing.target;engine='rules';stop(false);modal(tr("ШІ мастеринг"),'<studio-mastering id="masteringContent" class="v"></studio-mastering>');$('modal').addEventListener('close',onClose);}
 async function run(manual=null){
   if(busy||!documentStore.active||editorNavigation.tab!=='studio'||rec?.state==='recording')return;
   cancel();const project=documentStore.project,i=++ticket,s={id:project.id,rev:documentStore.revision,signature:JSON.stringify(project)},x=copy(project),target=chosen,mode=manual?'manual':engine;busy=true;paint();
   try{
     if(projectSecs(x)>600||x.tracks.reduce((n,t)=>n+t.notes.length,0)>50000)throw Error(tr("Для локального мастерингу максимум 10 хвилин і 50 000 подій."));
     if(!x.tracks.some(t=>audible(x,t)&&t.vol>0&&t.notes.length))throw noSignal();
     stop(false);const beforeBuffer=await bounce(x);guard(s,i);const before=metrics(beforeBuffer);
     delete x.master.processing;let raw=await bounce(x,-1,true);guard(s,i);const base=metrics(raw);raw=null;
     let tone=rule(base,target),model=tr("Локальний автоматичний");
     if(manual){if(!validMasterTone(manual))throw Error(tr("Некоректні параметри"));tone=manual;model=tr("Ручне коригування");}
     if(mode==='qwen'){
       if(!profileReady()||!validMasterMetrics(base))throw Error(tr("Модель або показники недоступні; обери локальний режим."));
       const res=await localDesk.api('mastering','POST',{model:qwenModels[1],request:crypto.randomUUID(),consent:true,target,metrics:base});
       guard(s,i);if(!validMasterTone(res.plan)||res.model!==qwenModels[1])throw Error('Invalid local model result');
       tone=res.plan;model=res.model;localDesk.refresh().catch(()=>{});
     }
     if(base.peak>-.1||base.crest<7){tone={...tone,ratio:1};}
     const plan={...tone,gain:0,enabled:true,target};x.master.processing=plan;
     let probe=await bounce(x,-1,true);guard(s,i);const measured=metrics(probe);probe=null;
     plan.gain=round(cap(Math.min(masterTargets[target]-measured.lufs,-2.65-measured.peak,base.peak>-.1?0:8),-36,8));
     let afterBuffer=await bounce(x);guard(s,i);let after=metrics(afterBuffer);
     if(after.peak>-2.5){plan.gain=round(cap(plan.gain-0.2- (after.peak+2.5),-36,8));afterBuffer=await bounce(x);guard(s,i);after=metrics(afterBuffer);}
     if(after.peak>-2.5||!validMasterProcessing(plan))throw Error(tr("Безпечний рівень не досягнуто; зменш фейдери міксу."));
     pending={s,plan:copy(plan),model,before,after,beforeBuffer,afterBuffer,basePeak:base.peak};
   }finally{if(i===ticket){busy=false;paint();}}
 }
 async function refine(tone){
   if(!pending||!valid(pending.s))return;
   if(!validMasterTone(tone))throw Error(tr("Перевір межі параметрів."));
   return run(tone);
 }
 function audition(after){
   if(!pending||!valid(pending.s))return;stop(false);stopAudition();silencePreview();
   const c=context(),s=c.createBufferSource(),g=c.createGain(),m=pending;
   s.buffer=after?m.afterBuffer:m.beforeBuffer;
   const target=Math.min(m.before.lufs,m.after.lufs),level=after?m.after.lufs:m.before.lufs;
   g.gain.value=.65*Math.min(1,10**((target-level)/20));s.connect(g).connect(c.destination);s.start();source=s;
 }
 function apply(tone){
   const m=pending;
   if(!m||!valid(m.s))return notify(tr("Проєкт змінився."));
   if(!validMasterTone(tone)||Object.keys(tone).some(key=>tone[key]!==m.plan[key]))
     return notify(tr("Спочатку перерахуй параметри."));
   cancel();commit(tr("ШІ мастеринг"),()=>documentStore.project.master.processing=copy(m.plan));$('modal').close();
 }
 function toggle(){if(!documentStore.project.master.processing)return;cancel();commit(tr("Обхід мастерингу"),()=>documentStore.project.master.processing.enabled=!documentStore.project.master.processing.enabled);paint();}
 return {open,controls,report,paint,run,refine,apply,cancel,audition,stop:stopAudition,toggle,metrics,rule,setTarget:v=>{cancel();chosen=v;paint();},setEngine:v=>{cancel();engine=v;paint();}};
})();

export { mastering };
