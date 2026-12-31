import { localDesk } from './account.js';
import { language, tr } from './i18n.js';
import { commit, rec } from './io.js';
import { bank, copy, fxnames, instruments, kit, kitNames, pool, sectionLabel, track } from './music.js';
import { bars, createProjectCommands, projectChanges, secAt } from './offline-core.ts';
import { documentStore, editorNavigation, editorSelection, hosted, playbackState, sessionState } from './state.js';

// Deterministic local editing commands. Preview clones the existing project; only
// apply() may call the editor's normal commit, and every preview is single-use.
const producerActions = (() => {
  const pending = new WeakMap();
  const t = (uk,en) => language === "en" ? en : uk;
  const {parse,settings,clip,section,dropout,fade,rename,sectionName,editNotes,channel,require,integer,number,pct,summary} = createProjectCommands(t);
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const session = () => hosted ? localDesk.profile()?.id : null;
  function addTrack(x,a) {
    require(["synth","fm","sample","drum","audio"].includes(a.inst),"Невідомий тип інструмента.","Unknown instrument type.");
    require(x.tracks.length<80,"Досягнуто 80 доріжок.","80 track limit reached.");
    require(a.name==null||typeof a.name==="string"&&a.name.length<=60&&!/[\x00-\x1f\x7f]/.test(a.name),"Назва: до 60 символів.","Name: up to 60 characters.");
    const label=a.name?.trim()||instruments[a.inst],lane=track(a.inst==="audio"?7:a.inst==="drum"?0:3,label,a.inst);
    if(a.inst==="drum"){lane.map=kit(3);lane.mix=.6;}
    if(a.inst==="sample")lane.sample=pool("Піаніно")[0].id;
    const before=x.tracks.length;x.tracks.push(lane);
    return summary(t("Нова порожня доріжка","New empty track"),before,x.tracks.length,`${label} · ${instruments[a.inst]}`);
  }
  function controls(x,a) {
    const {track:lane,name}=channel(x,a.track,a.op!=="automation");
    if(a.op==="mix"){
      const fields={gain:"vol",pan:"pan",mute:"mute",solo:"solo"};
      require(Object.hasOwn(fields,a.field),"Невідомий параметр мікшера.","Unknown mixer control.");
      const field=fields[a.field];
      require(a.track!=="master"||field==="vol","Невідомий параметр майстера.","Unknown master control.");
      const old=lane[field],bool=field==="mute"||field==="solo";
      require(bool?typeof a.value==="boolean":field==="vol"?number(a.value,0,135):number(a.value,-100,100),"Мікшер: гучність 0–135%, панорама −100…100%, mute/solo — true/false.","Mixer: gain 0–135%, pan −100…100%, mute/solo true/false.");
      lane[field]=bool?a.value:a.value/100;
      const display=n=>bool?(n?t("Увімкнено","On"):t("Вимкнено","Off")):pct(n);
      const l={vol:t("Гучність","Gain"),pan:t("Панорама","Pan"),mute:"Mute",solo:"Solo"};
      return summary(`${name} · ${l[field]}`,display(old),display(lane[field]),field==="vol"&&a.value>100?t("Підсилення понад 100%: перевірте піки перед експортом.","Gain above 100%: check peaks before export."):"");
    }
    if(a.op==="fx"){
      require(Object.hasOwn(fxnames,a.effect),"Невідомий ефект.","Unknown effect.");
      const eq=a.effect==="eq",lim=a.effect==="limit";
      require(number(a.value,eq?-12:lim?50:0,eq?12:100)&&(a.on===undefined||typeof a.on==="boolean"),"Ефект: 0–100%, лімітер 50–100%, EQ −12…12 дБ.","Effect: 0–100%, limiter 50–100%, EQ −12…12 dB.");
      const all=lane.rack.filter(f=>f.id===a.effect);
      require(all.length<=1,"У ланцюгу кілька таких ефектів. Виберіть конкретний у редакторі FX.","Multiple matching effects in the rack. Choose one in the FX editor.");
      require(all.length||lane.rack.length<128,"Ланцюг ефектів заповнений.","Effect rack is full.");
      const state=f=>f?`${eq?`${f.v} dB`:pct(f.v)} · ${f.on?t("Увімкнено","On"):t("Обійдено","Bypassed")}`:t("Відсутній","Not present");
      const before=state(all[0]),next={id:a.effect,v:eq?a.value:a.value/100,on:a.on??true};
      if(all.length)Object.assign(all[0],next);else lane.rack.push(lim?{...next,smooth:true}:next);
      return summary(`${name} · ${fxnames[a.effect]}`,before,state(next),a.track==="master"&&lim&&!next.on?t("Захист майстра обійдено. Перевірте піки перед експортом.","Master limiter bypassed. Check peaks before export."):t(all.length?"Змінено наявний ефект.":"Додано до кінця ланцюга.",all.length?"Updated existing effect.":"Added at the end of the rack."));
    }
    require(integer(a.bar,1,bars(x))&&number(a.value,0,150),"Автоматизація секції: такт проєкту й 0–150%.","Section automation: project bar and 0–150%.");
    const z=secAt(x,a.bar-1),before=pct(lane.auto[z.start]??1);lane.auto[z.start]=a.value/100;
    return summary(`${name} · ${t("Автоматизація гучності","Gain automation")}`,before,pct(lane.auto[z.start]),`${sectionLabel(z)} · ${t("такти","bars")} ${z.start+1}–${z.start+z.bars}`);
  }
  // The only sounds that a model or a text command can choose: engines and built-in categories.
  const sounds={synth:"synth",fm:"fm",piano:"Піаніно",organ:"Орган",bells:"Дзвони",harp:"Арфа",flute:"Флейта",trumpet:"Труба",
    strings:"Струнні",violin:"Скрипка",cello:"Віолончель",contrabass:"Контрабас"};
  const soundOf=lane=>lane.inst==="drum"?kitOf(lane):lane.inst==="sample"&&lane.sample?tr(bank[lane.sample]?.cat||instruments.sample):instruments[lane.inst];
  const kitOf=lane=>{
    const k=kitNames.findIndex((_,k)=>Object.entries(kit(k)).every(([n,id])=>lane.map[n]===id));
    return k<0?instruments.drum:`${k} · ${kitNames[k]}`;
  };
  function sound(x,a) {
    const {track:lane,name}=channel(x,a.track);
    require(["synth","fm","sample"].includes(lane.inst),"Інструмент можна змінити лише на мелодичній MIDI-доріжці.","The instrument can be changed on a melodic MIDI track only.");
    require(Object.hasOwn(sounds,a.sound),"Інструмент: "+Object.keys(sounds).join(", ")+".","Instrument: "+Object.keys(sounds).join(", ")+".");
    const cat=sounds[a.sound],before=soundOf(lane),own=Object.keys(lane.map).length>0,inst=["synth","fm"].includes(cat)?cat:"sample";
    const change=lane.inst!==inst||inst==="sample"&&bank[lane.sample]?.cat!==cat;
    if(change){
      if(inst==="sample"){
        // The recording nearest to the notes needs the least change of pitch.
        const pitches=lane.notes.map(n=>n.n).sort((a,b)=>a-b),middle=pitches[pitches.length>>1]??60;
        lane.sample=pool(cat).filter(e=>Number.isFinite(e.n)).reduce((best,e)=>Math.abs(e.n-middle)<Math.abs(best.n-middle)?e:best).id;
      }
      lane.inst=inst;lane.map={};
      delete lane.soundProfile;
    }
    return summary(`${name} · ${t("Інструмент","Instrument")}`,before,soundOf(lane),t("Ноти залишаються.","The notes stay.")+
      (change&&own?t(" Окремо призначені нотам звуки прибрано."," Sounds assigned to single notes are removed."):""));
  }
  function drumKit(x,a) {
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst==="drum","Потрібна барабанна доріжка.","A drum track is required.");
    require(integer(a.kit,0,5),"Набір: 0–5.","Kit: 0–5.");
    const before=kitOf(lane);
    if(before!==`${a.kit} · ${kitNames[a.kit]}`||lane.soundProfile||!lane.mix){
      lane.map={...lane.map,...kit(a.kit)};
      lane.mix=[.24,.34,.65,.94,.67,.32][a.kit];
      delete lane.soundProfile;
    }
    return summary(`${name} · ${t("Набір барабанів","Drum kit")}`,before,kitOf(lane),t("Ноти залишаються.","The notes stay."));
  }
  const edits={tempo:settings,key:settings,swing:settings,track:addTrack,clip,
    mix:controls,fx:controls,automation:controls,section,dropout,sound,kit:drumKit,fade,rename};
  // What an edit really changed, for the report.
  const changesSince=(before,after=documentStore.project)=>projectChanges(before,after,{t,section:sectionName,sound:soundOf});
  function preview(input) {
    const ops=parse(input),project=documentStore.project,state=JSON.stringify(project),next=copy(project),changes=[],unchanged=[];
    for(const a of ops){
      const old=JSON.stringify(next),result=(edits[a.op]||editNotes)(next,a);
      if(JSON.stringify(next)!==old)changes.push(Object.freeze(result));
      else unchanged.push(result.title);
    }
    require(changes.length&&JSON.stringify(next)!==state,"Команди не змінюють проєкт.","The commands make no project changes.");
    require(next.tracks.every(l=>l.notes.length<=100000&&l.takes.length<=10000)&&next.tracks.reduce((n,l)=>n+l.notes.length+l.takes.length,0)<=250000,"Забагато подій у проєкті.","Too many events in the project.");
    for(let i=0;i<project.tracks.length;i++)if(project.tracks[i].lock)require(same(project.tracks[i],next.tracks[i]),"Заблоковані доріжки не можна змінювати.","Locked tracks cannot be changed.");
    const plan=Object.freeze({summary:Object.freeze(changes),changes:changes.length,unchanged:Object.freeze(unchanged)});
    pending.set(plan,{project,revision:documentStore.revision,who:session(),state,next});return plan;
  }
  function isCurrent(plan,quick=false) {
    const a=plan&&pending.get(plan);
    return !!a&&documentStore.project===a.project&&documentStore.revision===a.revision&&session()===a.who&&(quick||JSON.stringify(documentStore.project)===a.state);
  }
  // The project as it will be, for listening before the edit is accepted.
  function result(plan) {return isCurrent(plan)?copy(pending.get(plan).next):null;}
  function cancel(plan) {if(plan)pending.delete(plan);}
  function apply(plan) {
    require(isCurrent(plan),"Проєкт змінився або план уже використано. Створіть новий перегляд.","The project changed or the plan was already used. Preview again.");
    require(typeof rec==="undefined"||rec?.state!=="recording","Завершіть запис перед застосуванням.","Finish recording before applying edits.");
    const a=pending.get(plan),next=copy(a.next),before=documentStore.revision;
    pending.delete(plan);
    const armed=typeof sessionState.armedTrack!=="undefined"?documentStore.project.tracks.indexOf(sessionState.armedTrack):-1;
    commit(t("CoProducer · правки студії","CoProducer · studio edits"),target=>{
      if(typeof sessionState.armedTrack!=="undefined")sessionState.armedTrack=target.tracks[armed]||null;
      editorSelection.reset(editorSelection.track);
      // The song can become shorter.
      editorNavigation.bar=Math.min(editorNavigation.bar,bars(target)-1);
      if(playbackState.cursor>=bars(target)*16)playbackState.cursor=editorNavigation.bar*16;
    },false,next);
    require(documentStore.project===next&&documentStore.revision===before+1,"Не вдалося застосувати зміни.","Could not apply the changes.");
    return true;
  }
  return {parse,preview,isCurrent,result,cancel,apply,changesSince};
})();

export { producerActions };
