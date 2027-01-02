import { localDesk } from './account.js';
import { audioTools } from './audio-tools.js';
import { previewPart } from './audio.js';
import { coProducer } from './coproducer.js';
import { language, tr } from './i18n.js';
import { commit, creationStamp, rec, record, saveGeneratedProject } from './io.js';
import { $, bank, copy, sectionLabel, ton } from './music.js';
import { balanceActions, bars, effectActions, explainTerm, levelActions, talkChanges, talkPart, validateBlueprint, validateMix } from './offline-core.ts';
import { setSoundMode } from './online.js';
import { mixMaster } from './mix-master.js';
import { exportsPanel } from './panels.js';
import { producerActions } from './producer-actions.js';
import { producerBeat } from './producer-beat.js';
import { producerParts } from './producer-parts.js';
import { producerSounds } from './producer-sounds.js';
import { producerTalk } from './producer-talk.js';
import { localPlan, variant } from './producer.js';
import { layerMenu } from './separate.js';
import { timelineHistory } from './session.js';
import { documentStore, editorNavigation, editorSelection, hosted } from './state.js';
import { navTo, promptPanel } from './ui.js';

// The work behind a wish. Every job shows its result as a card and changes the project only after the user agrees.
// `y` is one turn of the chat, see turn() in producer-chat.js: phase, say, note, show, decide, permit and applied.
const producerJobs = (() => {
  const t=(uk,en)=>language==="en"?en:uk;
  const part=role=>producerParts.roleLabel(role);
  const writing=role=>({drums:t("Пишу барабани","Writing the drums"),bass:t("Пишу бас","Writing the bass"),chords:t("Пишу акорди","Writing the chords"),
    lead:t("Пишу мелодію","Writing the melody"),atmosphere:t("Пишу атмосферу","Writing the atmosphere"),percussion:t("Пишу перкусію","Writing the percussion")})[role];
  function label(job) {
    const {op}=job;
    if(op==="part")return part(job.role)+(job.from?" · "+producerParts.span({from:job.from,to:job.to??job.from}).toLowerCase():"");
    return {
      edit:t("Правки в пісні","Edits of the song"),beat:t("Новий біт","A new beat"),sound:t("Пошук звуку","Finding a sound"),stems:t("Розділити запис на шари","Splitting a recording into layers"),
      notes:t("Наспів у ноти","Humming to notes"),export:t("Експорт","Export"),balance:t("Баланс доріжок","Balance of the tracks"),level:t("Гучність","Volume"),effect:t("Ефект","An effect"),analyse:t("Аналіз пісні","Analysis of the song"),
      measure:t("Гучність і спектр","Loudness and spectrum"),master:"Mix & Master",song:t("Пісня крок за кроком","The song step by step"),
      clip:t("Аудіокліп","An audio clip"),midside:"Mid / Side",variant:t("Інший варіант пісні","Another version of the song"),
    }[op]??op;
  }

  // An edit that waits for a decision. `next` is a copy of the project with the edit.
  async function decideEdit(y,{title,changes,notDone=[],next,apply,current,items=[],warnings=[],log}) {
    const {target}=y;
    const card={kind:"edit",title,changes,notDone,items,warnings,current,
      listen(after) {
        const x=after?next?.():copy(documentStore.project);
        if(!x)return;
        const from=target?.from?target.from-1:Math.min(editorNavigation.bar,bars(x)-1), to=target?.to??Math.min(bars(x),from+4);
        previewPart(x,from*16,Math.min(to,bars(x))*16);
      },canListen:!!next};
    if(await y.decide(card)!=="yes"){y.note("skipped",title);return false;}
    if(!current())throw Error(producerParts.stale());
    if(rec?.state==="recording")throw Error(t("Завершіть запис перед застосуванням.","Finish recording before applying edits."));
    const before=copy(documentStore.project);
    await apply();
    y.applied(before,log??title);
    for(const text of notDone)y.note("skipped",text);
    return true;
  }
  const summary=plan=>plan.summary.map(({title,before,after,detail})=>({title,before,after,detail}));
  // Commands of the studio: exact words, or the checked answer of a model with a way to confirm it on the server.
  function commands(y,plan,title,approve) {
    return decideEdit(y,{title,changes:summary(plan),notDone:coProducer.noEffect(plan.unchanged),
      next:()=>producerActions.result(plan),current:quick=>producerActions.isCurrent(plan,quick),
      async apply() {await approve?.();producerActions.apply(plan);}});
  }
  // A copy of the project changed by the rules.
  function replacement(y,{x,msg},title) {
    const stamp=coProducer.stamp();
    return decideEdit(y,{title,changes:producerActions.changesSince(documentStore.project,x),next:()=>copy(x),current:quick=>coProducer.sameProject(stamp,quick),log:title,
      apply() {editorSelection.note=null;commit("CoProducer · "+msg,()=>{},false,x);}});
  }

  function inSong({from}) {
    if(from===0)throw Error(t("Такої секції в пісні немає. Назвіть такти або виберіть місце над полем вводу.","The song has no such section. Name the bars or choose a place above the prompt."));
  }
  async function writePart(y,job) {
    const {target}=y, id=coProducer.model, wish=job.wish||y.text;
    inSong(job);
    const fit=producerParts.fit({role:job.role,track:job.track??target?.track,from:job.from??target?.from,to:job.from?job.to:target?.to,mode:job.mode});
    if(fit.cut)y.note("info",t("За один раз пишеться до 128 тактів: ","One request writes up to 128 bars: ")+producerParts.span(fit.request).toLowerCase()+".");
    let model=coProducer.modelAvailable(id,"parts")?id:"";
    for(;;) {
      if(model) {
        const answer=await y.permit(id,"parts",{rules:true});
        if(!answer){y.note("skipped",label(job));return;}
        if(answer==="rules")model="";
      }
      y.phase(writing(job.role));
      if(model)y.sent(model,{wish,part:fit.request},t("А також ноти цих тактів, темп, тональність і секції.","And the notes of these bars, the tempo, the key and the sections."));
      let options;
      try {options=await y.patient(()=>producerParts.options(fit,{model,wish,signal:y.signal}));}
      finally {if(model)await y.quota();}
      const card={kind:"parts",data:options,cost:model?1:0,current:quick=>producerParts.valid(options,quick),listen:index=>producerParts.listen(options,index)};
      const answer=await y.decide(card);
      if(answer==="more")continue;
      if(!Number.isInteger(answer)){y.note("skipped",label({...job,...fit.request}));return;}
      const before=copy(documentStore.project), {track,feel}=await producerParts.choose(options,answer);
      y.applied(before,part(job.role)+" · "+producerParts.feelLabel(feel)+" · "+producerParts.span(fit.request).toLowerCase(),talkPart({...fit.request,track},feel),model);
      return;
    }
  }

  // A new song: first a plan, then the notes by the rules or by a model. The open project stays as it is.
  async function newBeat(y,job) {
    if(producerBeat.open)throw Error(t("Попередній біт ще не збережено. Збережіть або відкиньте його в картці внизу чату.","The previous beat is not saved yet. Save it or throw it away in the card at the end of the chat."));
    const wish=job.wish||y.text, id=coProducer.model, model=coProducer.modelAvailable(id,"blueprint")?id:"";
    let plan, remote=null;
    if(model) {
      if(!await y.permit(id,"chat"))return void y.note("skipped",label(job));
      y.phase(t("Складаю план пісні","Planning the song"));
      const brief=coProducer.remoteBrief(wish);
      y.sent(model,{prompt:brief.text},t("Лише опис: без даних відкритого проєкту.","Only the description: no data of the open project."));
      await localDesk.flush();
      const row=localDesk.active(), stamp=coProducer.stamp();
      if(!row)throw Error(tr("Спочатку збережіть проєкт"));
      const {id:project,version}=row;
      let result;
      try {
        result=await y.patient(()=>localDesk.api("blueprint","POST",{id:project,version,prompt:brief.text,model,...coProducer.talkFields(model,"blueprint",null),request:crypto.randomUUID()},y.signal));
      } finally {await y.quota();}
      if(result.model!==model)throw Error(tr("Модель не збігається"));
      plan=coProducer.verifyConstraints(validateBlueprint(result.plan),brief.settings);
      remote={id:project,version,token:result.token,stamp,brief:brief.text,article:typeof result.article==="string"?result.article:""};
    } else plan=coProducer.localBlueprint(wish);
    // The same song for listening, for the model that writes the notes and for saving.
    let song=null;
    const stamp=coProducer.stamp();
    const base=()=>song??=coProducer.fromBlueprint(plan), rows=()=>{const row=hosted&&localDesk.active();return !remote||row?.id===remote.id&&row.version===remote.version;};
    const card={kind:"plan",arrangement:()=>coProducer.describeOriginal(plan),model:model?coProducer.modelName(model):"",
      current:quick=>coProducer.sameProject(remote?.stamp??stamp,quick)&&rows(),
      offer:()=>model?producerBeat.offer(model,remote.article):null,listen:()=>previewPart(copy(base()),0,Math.min(16,plan.bars)*16)};
    for(;;) {
      const answer=await y.decide(card);
      if(!answer||answer==="no")return void y.note("skipped",label(job));
      if(answer.notes) {
        const offer=producerBeat.offer(model,remote.article);
        if(!offer||offer.disabled)throw Error(offer?.note??tr("Рушій недоступний"));
        if(!await y.permit(id,"beat",{text:()=>producerBeat.offer(model,remote.article).consent}))continue;
        const started=producerBeat.start({plan,brief:remote.brief,model,base:base(),name:answer.article??"",onDone:result=>created(y,result)});
        if(!started)throw Error(tr("Рушій недоступний"));
        y.say(t("Модель пише ноти. Стежте за карткою внизу чату: можна працювати далі, але не закривайте вкладку.","The model is writing the notes. Watch the card at the end of the chat: you can go on working, but keep this tab open."));
        return;
      }
      y.phase(t("Створюю новий проєкт","Creating a new project"));
      const source=creationStamp();
      if(!card.current())throw Error(producerParts.stale());
      if(remote) {
        const {id:project,version,token}=remote;
        const result=await localDesk.api("blueprint/approve","POST",{id:project,version,token,plan});
        if(!card.current()||JSON.stringify(result.plan)!==JSON.stringify(plan))throw Error(tr("План змінився"));
      }
      y.moves();
      created(y,await saveGeneratedProject(base(),source));
      return "moved";
    }
  }
  function created(y,result) {
    if(result)y.created(result);
    else y.note("skipped",t("Біт відкинуто. Проєкт не змінився.","The beat was thrown away. The project did not change."));
  }

  // Audio jobs work with the clip that is selected in the editor.
  function audioClip(y,job) {
    const wanted=(job.track??y.target?.track??editorSelection.track+1)-1, {tracks}=documentStore.project;
    const clips=tracks.flatMap((lane,i)=>lane.inst==="audio"?lane.notes.flatMap((n,j)=>bank[n.src]?[{i,j}]:[]):[]);
    const same=clips.filter(c=>c.i===wanted), found=same.find(c=>c.i===editorSelection.track&&c.j===editorSelection.clip)??same[0]??clips[0];
    if(!found) {
      y.say(t("У проєкті немає аудіокліпів. Імпортуйте або запишіть звук, і я з ним попрацюю.","The project has no audio clips. Import or record a sound, and I will work with it."));
      y.next([{label:t("Імпортувати аудіо","Import audio"),plan:[{op:"open",page:"import"}]}]);
      return false;
    }
    if(found.i!==editorSelection.track||found.j!==editorSelection.clip)producerSounds.focusClip(found.i+":"+found.j);
    return true;
  }
  async function midSide(y) {
    if(!audioClip(y,{}))return;
    y.phase(t("Розкладаю запис на центр і боки","Splitting the recording into the centre and the sides"));
    const plan=await audioTools.preview({operation:"mid-side"}), stamp=coProducer.stamp();
    try {
      await decideEdit(y,{title:"Mid / Side",changes:[],items:plan.layers.map(l=>[l.name,t("пік ","peak ")+(Number.isFinite(l.peakDb)?l.peakDb.toFixed(1)+" dBFS":"—")]),
        warnings:plan.warnings,current:quick=>coProducer.sameProject(stamp,quick),apply:()=>audioTools.apply(plan.id)});
    } finally {audioTools.cancel(plan.id);}
  }

  // What is in the song, from the project itself.
  function describe() {
    const {project}=documentStore, playing=project.tracks.filter(lane=>lane.notes.length);
    const lines=[project.bpm+" BPM · "+ton(project)+" · "+bars(project)+t(" тактів"," bars"),
      t("Секції: ","Sections: ")+project.sections.map(z=>(z.title||sectionLabel(z))+" "+(z.start+1)+"–"+(z.start+z.bars)).join(", ")];
    lines.push(playing.length?t("Грають: ","Playing: ")+playing.map(lane=>(project.tracks.indexOf(lane)+1)+" · "+lane.name+(lane.mute?t(" (вимкнено)"," (muted)"):"")).join(", "):t("Нот і записів ще немає.","There are no notes or recordings yet."));
    return lines.join("\n");
  }
  const fileKinds={wav:"WAV",mp3:"MP3",midi:"MIDI",stems:t("доріжки окремо","separate tracks"),project:"JSON"};

  const jobs={
    part:writePart, beat:newBeat, midside:midSide,
    async sound(y,job) {
      y.phase(t("Шукаю звук","Looking for the sound"));
      y.show({kind:"sounds"});
      if(job.wish)await producerSounds.find(job.wish);
    },
    stems(y,job) {
      if(!audioClip(y,job))return;
      y.say(y.msg.text||t("Відкрито «Аудіошари»: запис стане атаками, басом, центром і залишком. Оригінал не змінюється.","“Audio layers” is open: the recording becomes hits, bass, centre and the rest. The original does not change."));
      layerMenu();
    },
    notes(y,job) {
      if(!audioClip(y,job))return;
      y.show({kind:"clip"});
      y.say(y.msg.text||t("Чистий запис одного голосу стане нотами на вибраному інструменті. Виберіть інструмент і натисніть «Розпізнати ноти».","A clean recording of one voice becomes notes on the chosen instrument. Choose the instrument and press “Recognize notes”."));
    },
    clip(y,job) {if(audioClip(y,job))y.show({kind:"clip"});},
    export(y,job) {
      y.say(y.msg.text||t("Відкрито вікно експорту. Виберіть формат: ","The export window is open. Choose the format: ")+(fileKinds[job.kind]??"WAV")+".");
      exportsPanel();
    },
    master(y) {y.say(y.msg.text||t("Відкрито Mix & Master. Порівняйте звук до і після, тоді застосуйте.","Mix & Master is open. Compare the sound before and after, then apply it."));mixMaster.open();},
    async balance(y) {
      let plan;
      try {plan=producerActions.preview(balanceActions(documentStore.project));}
      catch {return y.say(y.msg.text||t("Гучність і панорама вже збалансовані за правилами, або в пісні ще нема чого балансувати.","The levels and the panning already follow the rules, or there is nothing to balance yet."));}
      if(!y.msg.text)y.say(t("Стартовий баланс за ролями доріжок. Послухайте до і після.","A starting balance by the roles of the tracks. Listen before and after."));
      await commands(y,plan,label({op:"balance"}));
    },
    async level(y,job) {
      inSong(job);
      const {track,from,to}={...y.target,...job}, wish={...job,track:job.track??(job.roles.length?undefined:track)}, actions=levelActions(documentStore.project,wish,from,to);
      if(!actions.length)throw Error(t("Немає незаблокованої доріжки з такою роллю. Виберіть доріжку над полем вводу.","There is no unlocked track with this role. Choose a track above the prompt."));
      await commands(y,producerActions.preview(actions),label({op:"level"}));
    },
    async effect(y,job) {
      const actions=effectActions(documentStore.project,{...job,track:job.track??(job.roles.length?undefined:y.target?.track)});
      if(!actions.length)throw Error(t("Тут нема чого змінювати: немає такої доріжки або на ній немає цього ефекту.","There is nothing to change here: no such track, or it does not have this effect."));
      await commands(y,producerActions.preview(actions),label({op:"effect"}));
    },
    async analyse(y) {
      y.phase(t("Аналізую пісню","Analysing the song"));
      y.show({kind:"report",report:coProducer.studioAnalysis(await audioTools.analyze({scope:"mix"}))});
    },
    async measure(y) {
      y.phase(t("Вимірюю гучність","Measuring the loudness"));
      y.show({kind:"levels"});
      await producerSounds.measure("mix");
    },
    song(y) {
      y.guide();
      y.say(t("Пройдемо пісню секціями: барабани, бас, акорди, мелодія, атмосфера, перкусія. Кожен вибір скасовується окремо.","We go through the sections of the song: drums, bass, chords, melody, atmosphere, percussion. Every choice has an undo of its own."));
    },
    describe(y) {y.say(describe());},
    explain(y,job) {y.say(explainTerm(job.term,language));},
    rules(y) {
      y.say(t("Без ШІ студія працює на цьому комп’ютері й не бере кредитів. Вона розуміє прості слова: новий біт із жанром і темпом, партію, баланс, звук, розділення запису, експорт. Точні команди: «темп 124», «2 гучність 80», «3 ефект reverb 30».",
        "Without AI the studio works on this computer and takes no credits. It understands plain words: a new beat with a genre and a tempo, a part, balance, a sound, splitting a recording, export. Exact commands: “tempo 124”, “2 volume 80”, “3 fx reverb 30”."));
    },
    async variant(y,job) {
      const names={scheme:t("Інша схема секцій","Another structure"),sounds:t("Інші звуки","Other sounds"),notes:t("Інші ноти баса й мелодії","Other notes of the bass and the melody")};
      if(documentStore.project.tracks.length<6||documentStore.project.tracks.some(lane=>lane.lock))
        return y.say(t("Для цього потрібні шість основних доріжок без замків.","This needs the six main tracks without locks."));
      await replacement(y,variant(job.kind),names[job.kind]);
    },
    open(y,{page}) {
      const names={library:t("Відкрито бібліотеку.","The library is open."),online:t("Відкрито онлайн-каталоги звуків. Слова пошуку підуть в інтернет лише після вашого пошуку.","The online catalogues are open. Search words go to the internet only when you search."),
        reference:t("Відкрито аналіз референсу. Файл лишається на цьому комп’ютері.","The reference analysis is open. The file stays on this computer."),import:t("Виберіть файл: аудіо, MIDI або проєкт.","Choose a file: audio, MIDI or a project."),
        record:t("Запис: вибрана доріжка, звук з мікрофона.","Recording: the selected track, sound from the microphone."),brief:t("Відкрито текстовий бриф проєкту.","The text brief of the project is open."),history:t("Відкрито історію сесії.","The history of the session is open.")};
      y.say(names[page]);
      if(page==="import")$("files").click();
      else if(page==="record")return record();
      else if(page==="brief")promptPanel();
      else if(page==="history")timelineHistory();
      else if(page==="online"){navTo("library");setSoundMode("online");}
      else navTo(page);
    },
  };
  return {label,has:op=>Object.hasOwn(jobs,op),run:(y,job)=>jobs[job.op](y,job),commands,replacement,decideEdit,localPlan,
    mix(y,plan,approve) {
      validateMix(plan,documentStore.project);
      const actions=plan.edits.map(({index,action,value})=>({op:"mix",track:index,field:action,value}));
      return {memo:talkChanges(documentStore.project,actions),run:()=>commands(y,producerActions.preview(actions),t("Правки міксу","Edits of the mix"),approve)};
    }};
})();

export { producerJobs };
