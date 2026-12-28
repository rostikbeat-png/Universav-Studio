"use strict";
// Deterministic local editing commands. Preview clones the existing project; only
// apply() may call the editor's normal commit, and every preview is single-use.
const producerActions = (() => {
  const pending = new WeakMap();
  const t = (uk,en) => language === "en" ? en : uk;
  const {parse,settings,clip,section,dropout,fade,rename,sectionName,editNotes,batchNotes,arrangeBlank,channel,require,integer,number,obj,pct,summary} = createProjectCommands(t);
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
  // Only the explicit local handoff preview can invoke instrument, drums and soundProfile.
  function instrument(x,a){
    const {track:lane,name}=channel(x,a.track);
    require(["synth","fm","sample"].includes(lane.inst)&&["synth","fm","sample"].includes(a.inst),
      "Доступні synth, fm, sample на мелодичній MIDI-доріжці.","Use synth, fm or sample on a melodic MIDI track.");
    const old=lane.inst, waves=["sine","triangle","square","sawtooth"];
    for(const k of ["wave","second"])if(a[k]!==undefined)require(waves.includes(a[k]),"Невідома форма хвилі.","Unknown oscillator waveform.");
    for(const [k,min,max] of [["cut",100,20000],["detune",0,35],["attack",.001,1],["release",.01,4]])
      if(a[k]!==undefined)require(number(a[k],min,max),"Параметр інструмента поза межами.","Instrument parameter outside limits.");
    require(a.sample===undefined||a.inst==="sample"&&typeof a.sample==="string"&&/^v\d+$/.test(a.sample)&&Object.hasOwn(bank,a.sample),
      "Лише ID вбудованого семплу зі знімка.","Only a built-in sample ID from the snapshot.");
    require(a.inst!=="sample"||a.sample!==undefined||old==="sample"&&!!lane.sample,
      "Для sample потрібен ID вбудованого семплу.","Sample mode requires a built-in sample ID.");
    lane.inst=a.inst;
    if(a.sample!==undefined)lane.sample=a.sample;
    for(const k of ["wave","second","cut","detune","attack","release"])if(a[k]!==undefined)lane[k]=a[k];
    return summary(name+" · "+t("Інструмент","Instrument"),old,lane.inst,Object.entries(a).filter(([k])=>!["op","track","inst"].includes(k)).map(([k,v])=>k+"="+v).join(" · "));
  }
  function drums(x,a){
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst==="drum","Потрібна барабанна доріжка.","A drum track is required.");
    require(a.kit!==undefined||a.map!==undefined||a.mix!==undefined,"Вкажи kit, map або mix.","Choose kit, map or mix.");
    if(a.kit!==undefined)require(integer(a.kit,0,5),"Kit 0–5.","Kit 0–5.");
    if(a.mix!==undefined)require(number(a.mix,0,1),"Mix 0–1.","Mix 0–1.");
    if(a.map!==undefined)require(obj(a.map)&&Object.keys(a.map).length<=128&&Object.entries(a.map).every(([k,v])=>/^\d+$/.test(k)&&integer(+k,0,127)&&typeof v==="string"&&/^v\d+$/.test(v)&&Object.hasOwn(bank,v)),
      "Мапа барабанів: MIDI 0–127, вбудовані семпли.","Drum map: MIDI 0–127, built-in samples.");
    const before=Object.keys(lane.map).length;
    if(a.kit!==undefined)lane.map=kit(a.kit);
    if(a.map!==undefined)lane.map={...lane.map,...a.map};
    if(a.mix!==undefined)lane.mix=a.mix;
    return summary(name+" · Drums",before+" "+t("семплів","samples"),Object.keys(lane.map).length+" "+t("семплів","samples"),Object.entries(a).filter(([k])=>!["op","track"].includes(k)).map(([k,v])=>k+"="+JSON.stringify(v)).join(" · "));
  }
  function soundProfile(x,a){
    require(a.profile==="dark-trap"&&typeof applyTrapSound==="function",
      "Цей профіль недоступний у поточній збірці.","This sound profile is unavailable in this build.");
    require(x.tracks.length>=6&&x.tracks.slice(0,6).every(l=>!l.notes.length&&!l.takes.length&&!l.lock&&l.inst!=="audio")&&!x.master.lock,
      "Профіль потребує шести порожніх незаблокованих MIDI-доріжок.","Profile requires six empty, unlocked MIDI tracks.");
    applyTrapSound(x,[0,1,2,3,4,5],true);
    return summary(t("Профіль звучання","Sound profile"),t("Налаштування порожніх доріжок","Empty-track settings"),"Dark trap",t("Перші 6 доріжок та master: інструменти, мікс і FX. MIDI не створюється.","First six tracks and master: instruments, mix and FX. No MIDI generated."));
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
  const edits={tempo:settings,key:settings,swing:settings,track:addTrack,clip,notes:batchNotes,instrument,arrangement:arrangeBlank,drums,soundprofile:soundProfile,
    mix:controls,fx:controls,automation:controls,section,dropout,sound,kit:drumKit,fade,rename};
  // What an edit really changed, for the report.
  const changesSince=before=>projectChanges(before,documentStore.project,{t,section:sectionName,sound:soundOf});
  function preview(input,extended=false) {
    const ops=parse(input,extended),project=documentStore.project,state=JSON.stringify(project),next=copy(project),changes=[],unchanged=[];
    for(const a of ops){
      const old=JSON.stringify(next),result=(edits[a.op]||editNotes)(next,a);
      if(JSON.stringify(next)!==old)changes.push(Object.freeze(result));
      else unchanged.push(result.title);
    }
    require(changes.length&&JSON.stringify(next)!==state,"Команди не змінюють проєкт.","The commands make no project changes.");
    require(next.tracks.every(l=>l.notes.length<=100000&&l.takes.length<=10000)&&next.tracks.reduce((n,l)=>n+l.notes.length+l.takes.length,0)<=250000,"Забагато подій у проєкті.","Too many events in the project.");
    for(let i=0;i<project.tracks.length;i++)if(project.tracks[i].lock)require(same(project.tracks[i],next.tracks[i]),"Заблоковані доріжки не можна змінювати.","Locked tracks cannot be changed.");
    const plan=Object.freeze({summary:Object.freeze(changes),changes:changes.length,unchanged:Object.freeze(unchanged)});
    pending.set(plan,{project,revision:documentStore.revision,who:session(),state,next,extended});return plan;
  }
  function isCurrent(plan) {
    const a=plan&&pending.get(plan);
    return !!a&&documentStore.project===a.project&&documentStore.revision===a.revision&&session()===a.who&&JSON.stringify(documentStore.project)===a.state;
  }
  function cancel(plan) {if(plan)pending.delete(plan);}
  function apply(plan) {
    require(isCurrent(plan),"Проєкт змінився або план уже використано. Створіть новий перегляд.","The project changed or the plan was already used. Preview again.");
    require(typeof rec==="undefined"||rec?.state!=="recording","Завершіть запис перед застосуванням.","Finish recording before applying edits.");
    const a=pending.get(plan),next=copy(a.next),before=documentStore.revision;
    pending.delete(plan);
    const armed=typeof armedTrack!=="undefined"?documentStore.project.tracks.indexOf(armedTrack):-1;
    commit(a.extended?t("Keks · локальні правки","Keks · local edits"):t("CoProducer · правки студії","CoProducer · studio edits"),target=>{
      if(typeof armedTrack!=="undefined")armedTrack=target.tracks[armed]||null;
      editorSelection.reset(editorSelection.track);
      // The song can become shorter.
      bar=Math.min(bar,bars(target)-1);
      if(cursor>=bars(target)*16)cursor=bar*16;
    },false,next);
    require(documentStore.project===next&&documentStore.revision===before+1,"Не вдалося застосувати зміни.","Could not apply the changes.");
    return true;
  }
  return {parse,preview,isCurrent,cancel,apply,changesSince};
})();
