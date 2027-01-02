import { localDesk } from './account.js';
import { previewPart, stop } from './audio.js';
import { coProducer } from './coproducer.js';
import { language, tr } from './i18n.js';
import { creationStamp, saveGeneratedProject } from './io.js';
import { colors, copy, fx, kit, limiter } from './music.js';
import { aiTasks, applyBeat, applyBeatSounds, beatFacts, beatSounds, beatSteps, freeEngines,
  partRoles, validateBeat } from './offline-core.ts';
import { hosted } from './state.js';
import { heardOption, tryOn } from './trial.js';
import { notify } from './ui.js';

// A whole beat by a model. After an approved plan the model writes six parts in three requests, one after another.
// Nothing is saved until save(): the beat becomes a new project, the open one stays as it is.
const producerBeat = (() => {
  const t=(uk,en)=>language==="en"?en:uk;
  // state: reading (Wikipedia), waiting (for the limit of a minute), writing, stopped, ready, saving.
  let beat=null, timer=null, wake=null, done=null, drawn=null;
  const busy=()=>!!beat&&["reading","waiting","writing","saving"].includes(beat.state);
  const refresh=()=>{for(const el of document.querySelectorAll("studio-producer,studio-producer-prompt"))el.refresh();};
  const engineOf=id=>freeEngines.find(e=>e.models.some(m=>m.id===id));
  const credits=()=>hosted?localDesk.profile().quota.remaining:0;
  const label=step=>beatSteps[step].map(role=>coProducer.focusLabels()[role]).join(" + ");
  const written=step=>beatSteps[step].every(role=>beat.parts.some(part=>part.role===role));
  // What the model chose, for example: Drill kit · Triangle and rim.
  const sounds=step=>beatSteps[step].map(role=>{
    const sound=beatSounds[role][beat.parts.find(part=>part.role===role).tone.sound];
    return t(sound.uk,sound.en);
  }).join(" · ");
  const missing=()=>beatSteps.map((_,step)=>step).filter(step=>!written(step));

  // What the card of a finished plan says about this way to write the notes.
  function offer(model,article="") {
    if(!coProducer.modelAvailable(model,"beat"))return null;
    const count=beatSteps.length, name=engineOf(model).label, left=credits();
    return {
      credits:count, disabled:left<count, article,
      note:left<count?t("Для цілого біта потрібно "+count+" кредити, лишилося "+left+".","A whole beat needs "+count+" credits, "+left+" left."):
        t("Модель сама вибирає звуки й пише партії парами: "+beatSteps.map((_,step)=>label(step).toLowerCase()).join("; ")+". Це займе до "+minutes(model)+" хв. Готовий біт ви спершу послухаєте.",
          "The model chooses the sounds and writes the parts in pairs: "+beatSteps.map((_,step)=>label(step).toLowerCase()).join("; ")+". This takes up to "+minutes(model)+" min. You listen to the beat before anything is saved."),
      consent:t("Погоджуюся на "+count+" зовнішні запити безкоштовного рівня API "+name+", один за одним ("+count+" кредити студії). Кожне «Написати ще раз» — ще один такий запит (1 кредит). Дозволяю передати "+name+": опис треку, план (жанр, темп, тональність, секції), ноти та вибрані звуки, які модель уже написала для цього біта. Якщо в картці плану вказано виконавця або стиль, студія один раз шукає цю назву у Вікіпедії й додає до запитів кілька речень звідти. Дані ваших проєктів не передаються. Платні моделі не підставляються. Не вводьте особисті дані та посилання.",
        "I agree to "+count+" external free-tier API requests to "+name+", one after another ("+count+" Studio credits). Every “Write again” is one more such request (1 credit). I allow sending "+name+" the track brief, the plan (genre, tempo, key, sections), the notes the model already wrote for this beat and the sounds it chose. If the card of the plan names an artist or a style, the studio looks this name up in Wikipedia once and adds a few sentences from there to the requests. No data of your projects is sent. No paid fallback. Do not enter private data or links."),
    };
  }
  const minutes=model=>Math.ceil((beatSteps.length*coProducer.pauseOf(model)/1000+30)/60);

  // The approved plan, its brief and model, and the song that the rules wrote by this plan. One set of sounds for the whole work: the saved beat sounds as it did in the preview.
  // `onDone` gets the new project, or null when the beat was thrown away.
  function start({plan,brief,model,base,name="",onDone}) {
    if(beat||!coProducer.modelAvailable(model,"beat")||credits()<beatSteps.length)return false;
    done=onDone;
    beat={plan,brief,model,base,user:localDesk.profile().id,parts:[],filled:false,error:"",state:"writing",step:0,until:0,name:name.trim(),about:null,answers:beatSteps.map(()=>0)};
    begin();
    return true;
  }
  // A beat does not fail without the facts: the model then uses only what it knows.
  async function begin() {
    const y=beat;
    if(y.name){
      y.state="reading";refresh();
      try{
        const {found}=await localDesk.api("reference","POST",{name:y.name,consent:aiTasks.beat.consent.external});
        if(typeof found?.title==="string"&&typeof found.text==="string")y.about={title:found.title,text:found.text.slice(0,beatFacts)};
      }catch(e){y.lost=tr(e.message);}
    }
    return write([0,1,2]);
  }
  function sleep(until) {
    return new Promise(done=>{wake=done;timer=setTimeout(done,Math.max(0,until-Date.now()));}).finally(()=>{clearTimeout(timer);timer=wake=null;});
  }
  async function write(steps) {
    const y=beat;
    Object.assign(y,{error:"",stopping:false});
    try {
      for(let i=0,tries=1;i<steps.length&&!y.stopping;) {
        const step=steps[i];
        y.step=step;
        if(localDesk.profile()?.id!==y.user)throw Error(t("Обліковий запис змінився.","The account changed."));
        if(!coProducer.modelAvailable(y.model,"beat"))throw Error(t("Модель зараз недоступна. Спробуйте пізніше.","The model is not available now. Try again later."));
        if(!credits())throw Error(tr("Кредити вичерпано"));
        y.state="writing";refresh();
        const request={plan:y.plan,step,facts:y.about?.text??"",written:y.parts.filter(part=>!beatSteps[step].includes(part.role))};
        try {
          const result=await localDesk.api("beat","POST",{model:y.model,consent:aiTasks.beat.consent.external,prompt:y.brief,request:crypto.randomUUID(),beat:request});
          if(result.model!==y.model)throw Error(tr("Модель не збігається"));
          y.parts=[...request.written,...validateBeat({parts:result.parts},request).parts];
          y.answers[step]++;
          i++;tries=1;
        } catch(e) {
          // The limit of a minute: the service says when to come again, and the refused request costs nothing.
          if(!e?.retry||tries++>3)throw e;
          if(!y.stopping){y.until=Date.now()+(e.retry+1)*1000;y.state="waiting";refresh();await sleep(y.until);}
        } finally {await localDesk.refresh().catch(()=>{});}
      }
    } catch(e){y.error=tr(e.message);}
    y.state=y.filled||!missing().length?"ready":"stopped";
    refresh();
    // The user may be working on another project meanwhile.
    if(y.state==="ready"&&!y.error)notify(t("Біт готовий. Послухайте його в чаті продюсера.","The beat is ready. Listen to it in the producer chat."));
  }
  // A request that is on its way is paid for, so its notes are kept.
  function pause() {
    if(!beat||!["waiting","writing"].includes(beat.state)||beat.stopping)return;
    beat.stopping=true;wake?.();refresh();
  }
  function go() {
    if(beat?.state==="stopped"&&credits())return write(missing());
  }
  function again(step) {
    if(beat?.state==="ready"&&beatSteps[step]&&credits()){stop();return write([step]);}
  }
  // The parts that the model did not write come from the studio rules, which wrote the same plan.
  function fill() {
    if(beat?.state!=="stopped"||!beat.parts.length)return;
    Object.assign(beat,{filled:true,state:"ready",error:""});refresh();
  }
  function song() {
    const x=copy(beat.base);
    applyBeat(x,beat.plan,beat.parts);
    applyBeatSounds(x,beat.plan.genre,beat.parts,{kit,fx,limiter});
    if(!beat.filled)for(const step of missing())for(const role of beatSteps[step])x.tracks[partRoles.indexOf(role)].notes=[];
    return x;
  }
  function listen(from=0,rules=false) {
    if(!beat||beat.state==="saving"||!beat.parts.length)return;
    const x=rules?copy(beat.base):song();
    previewPart(x,from*16,beat.plan.bars*16);
    // The line runs over the map only when the map is what is heard.
    if(!rules)tryOn({x,options:beat,index:0,track:-1,start:0,phrase:beat.plan.bars,other:true});
  }
  // The whole beat in small: a row of notes for every part. The notes of a new answer draw themselves in.
  function map(steps) {
    if(drawn?.parts!==beat.parts||drawn.filled!==beat.filled)drawn={parts:beat.parts,filled:beat.filled,tracks:beat.parts.length?song().tracks:[]};
    return {bars:beat.plan.bars,heard:heardOption(beat)>=0,rows:partRoles.map((role,i)=>{
      const step=beatSteps.findIndex(roles=>roles.includes(role));
      return {label:coProducer.focusLabels()[role],kind:steps[step].kind,note:steps[step].note,answer:beat.answers[step],color:colors[i],drum:["drums","percussion"].includes(role),notes:drawn.tracks[i]?.notes??[]};
    })};
  }
  async function save() {
    const y=beat;
    if(y?.state!=="ready")return;
    stop();
    Object.assign(y,{state:"saving",error:""});refresh();
    try {
      const x=song(), rules=missing(), name=coProducer.modelName(y.model);
      x.log.push(t("Ноти написала модель ","Notes written by the model ")+name+(rules.length?t(". Без ШІ: ",". Without AI: ")+rules.map(label).join(", "):""));
      const result=await saveGeneratedProject(x,creationStamp());
      end(result);
    } catch(e){y.state="ready";y.error=tr(e.message);refresh();}
  }
  function reject() {
    if(!beat||busy())return;
    stop();end(null);
  }
  function end(result) {
    const tell=done;
    beat=done=drawn=null;
    tell?.(result);
    refresh();
  }
  function view() {
    if(!beat)return null;
    const {plan,model,state,step,parts,filled,error,stopping,until}=beat, left=credits(), rest=missing();
    const names={done:t("написала модель","by the model"),writing:t("модель пише…","the model is writing…"),waiting:t("наступна","next"),
      todo:t("ще не написано","not written yet"),rules:t("без ШІ","without AI")};
    const status={
      reading:t("Читаю Вікіпедію: ","Reading Wikipedia: ")+beat.name+"…",
      waiting:t("Чекаю, доки сервіс дозволить наступний запит. Можна працювати в студії, але не закривайте вкладку.","Waiting until the service allows the next request. You can work in the studio, but keep this tab open."),
      writing:t("Модель пише: ","The model is writing: ")+label(step).toLowerCase()+". "+t("Не закривайте вкладку.","Keep this tab open."),
      saving:t("Зберігаю новий проєкт…","Saving the new project…"),
      stopped:parts.length?t("Зупинено. Написане лишається, можна продовжити.","Stopped. What is written stays, you can go on."):t("Зупинено. Нічого ще не написано.","Stopped. Nothing is written yet."),
      ready:t("Біт готовий. Послухайте його. Збережеться він лише після вашого рішення.","The beat is ready. Listen to it. It is saved only when you decide so."),
    };
    const steps=beatSteps.map((_,i)=>{
      const now=(state==="waiting"||state==="writing")&&i===step, kind=now?state:written(i)?"done":filled?"rules":"todo";
      return {label:label(i),kind,note:names[kind],sounds:written(i)?sounds(i):""};
    });
    return {
      state, busy:busy(), model:coProducer.modelName(model), arrangement:coProducer.describeOriginal(plan),
      status:stopping&&state==="writing"?t("Зупинюся після цієї відповіді: запит уже надіслано.","Stopping after this answer: the request is already sent."):status[state],
      error, until:state==="waiting"&&!stopping?until:0, stopping:!!stopping,
      steps, map:map(steps),
      about:beat.about&&{...beat.about,url:"https://en.wikipedia.org/wiki/"+encodeURIComponent(beat.about.title.replaceAll(" ","_"))},
      alone:beat.name&&!beat.about&&state!=="reading"?beat.lost?t("Довідку не отримано: ","No facts received: ")+beat.lost+t(" Модель спирається на те, що знає сама."," The model uses only what it knows."):
        t("У Вікіпедії немає придатного тексту про «","Wikipedia has no suitable text about “")+beat.name+t("». Модель спирається на те, що знає сама.","”. The model uses only what it knows."):"",
      heard:parts.length>0, left:rest.length, credits:left,
    };
  }
  return {offer,start,busy,view,pause,go,again,fill,listen,save,reject,get open() {return !!beat;}};
})();

export { producerBeat };
