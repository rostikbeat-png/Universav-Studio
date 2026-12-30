import { localDesk } from './account.js';
import { previewPart, stop } from './audio.js';
import { coProducer } from './coproducer.js';
import { midiRegions } from './desk.js';
import { drawProducer } from './desktop.js';
import { current } from './editor.js';
import { language, tr } from './i18n.js';
import { commit, rec } from './io.js';
import { $, clamp, colors, copy, create, range, sectionLabel, seed, uniq } from './music.js';
import { applyPartOption, bars, containsBar, partRoles, pick, pitch, rand, talkPart,
  validatePartRequest, validateParts } from './offline-core.ts';
import { producerTalk } from './producer-talk.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, hosted } from './state.js';

// A part of the song in three options. The options come from a model through the server or from the
// built-in generator. The project changes only in choose(), with one commit.
const producerParts = (() => {
  const LONGEST=16, PHRASE=4;
  const t=(uk,en)=>language==="en"?en:uk;
  let shown=false, pending="", options=null, feedback="", isError=false;
  // Empty from, to and track follow the selection in the editor.
  let draft, engine="rules", picked=false, owner=null, song=null, last=null, written=[], formKey=0, consentKey=0;
  const emptyDraft=role=>({role,from:"",to:"",track:"",prompt:""});
  draft=emptyDraft("drums");

  const roleLabel=role=>coProducer.focusLabels()[role];
  const feelLabel=feel=>({simple:t("Простий","Simple"),groovy:t("Грувовий","Groovy"),busy:t("Насичений","Busy"),
    calm:t("Спокійний","Calm"),tense:t("Напружений","Tense"),bright:t("Світлий","Bright")})[feel];
  const span=r=>r.from===r.to?tr("Такт ")+r.from:tr("Такти ")+r.from+"–"+r.to;
  const stale=()=>t("Проєкт змінився. Ці варіанти вже не діють, підготуйте нові.","The project changed. These options no longer apply, prepare new ones.");
  const rules=()=>engine==="rules";
  const refresh=()=>document.querySelector("studio-producer")?.refresh();
  const redraw=()=>{if($("aside"))drawProducer();};
  const focusOn=id=>$(id)?.focus();

  const canWrite=id=>coProducer.modelAvailable(id,"parts");

  // Sections in pieces of at most 16 bars, one request covers no more.
  function places() {
    return documentStore.project.sections.flatMap(z=>range(Math.ceil(z.bars/LONGEST)).map(i=>({
      from:z.start+i*LONGEST+1, to:z.start+Math.min(z.bars,(i+1)*LONGEST), label:z.title||sectionLabel(z)
    })));
  }
  function selectedClip() {
    const lane=current();
    const clip=lane.inst==="audio"?null:midiRegions(lane).find(r=>containsBar(r,editorNavigation.bar));
    if(!clip)return null;
    const from=clip.start+LONGEST*Math.floor((editorNavigation.bar-clip.start)/LONGEST)+1;
    return {from,to:Math.min(clip.start+clip.bars,from+LONGEST-1),label:t("Вибраний кліп","Selected clip")};
  }
  const place=()=>selectedClip()||places().find(z=>editorNavigation.bar>=z.from-1&&editorNavigation.bar<z.to)||places()[0];
  // A note belongs to the bars where it begins, as in the shared checks.
  const notesIn=(lane,r)=>lane.notes.filter(n=>!n.src&&n.s>=(r.from-1)*16&&n.s<r.to*16).length;
  const hasPart=(role,r)=>documentStore.project.tracks.some(lane=>lane.kind===partRoles.indexOf(role)&&lane.inst!=="audio"&&notesIn(lane,r))||
    written.some(w=>w.role===role&&documentStore.project.tracks[w.track]&&w.from<=r.to&&w.to>=r.from&&notesIn(documentStore.project.tracks[w.track],r));
  // The request exactly as the form shows it. Bars without notes get a new part, notes are rewritten.
  function shape() {
    const auto=options?options.request:place(), {role}=draft, drums=role==="drums"||role==="percussion";
    const r={role,from:draft.from===""?auto.from:Number(draft.from),to:draft.to===""?auto.to:Number(draft.to)};
    const make=track=>({track,role,from:r.from,to:r.to,mode:track!=="new"&&notesIn(documentStore.project.tracks[track-1],r)?"replace":"add"});
    const allowed=request=>{try{return !!validatePartRequest(documentStore.project,request);}catch{return false;}};
    const list=documentStore.project.tracks.flatMap((lane,i)=>!lane.lock&&lane.inst!=="audio"&&(lane.inst==="drum")===drums&&allowed(make(i+1))?[i+1]:[]);
    const named=draft.track===""&&options?options.request.track:draft.track;
    let track=named==="new"?"new":Number(named);
    if(track!=="new"&&!list.includes(track)) {
      const own=list.filter(n=>documentStore.project.tracks[n-1].kind===partRoles.indexOf(role)), selected=editorSelection.track+1;
      track=own.includes(selected)?selected:own.find(n=>!notesIn(documentStore.project.tracks[n-1],r))??"new";
    }
    const request=make(track);
    return {request,list,replaced:request.mode==="replace"?notesIn(documentStore.project.tracks[track-1],r):0};
  }

  function valid(y) {
    // The request names its own bars and track, so a click elsewhere must not lose options that cost a credit.
    if(!y||!coProducer.sameProject(y.stamp))return false;
    const row=y.remote&&hosted&&localDesk.active();
    return !y.remote||row?.id===y.remote.id&&row.version===y.remote.version;
  }
  function drop() {
    if(options)stop();
    options=null;consentKey++;
  }
  function say(text,error=false) {feedback=text;isError=error;}
  // Another project: what was typed for the old one no longer fits.
  function sync() {
    const id=documentStore.project.id;
    if(owner!==id) {
      if(owner!==null){drop();say("");draft=emptyDraft(draft.role);formKey++;}
      owner=id;song=last=null;written=[];
    }
    if(options&&!valid(options)){drop();say(stale(),true);}
  }

  // Rules. Every feel changes the settings of the generator that writes whole songs.
  const ruleFeels={drums:["simple","groovy","busy"],bass:["simple","groovy","busy"],chords:["calm","groovy","bright"],
    lead:["simple","groovy","busy"],atmosphere:["calm","tense","bright"],percussion:["simple","groovy","busy"]};
  const rhythms={calm:[[0],[0,8],[0,10]],groovy:[[0,3,6,10],[0,6,12],[0,3,8,11],[0,4,7,10]],
    tense:[[0,4,8,12],[0,2,4,6,8,10,12,14],[0,6,8,14]],bright:[[2,6,10,14],[0,4,8,12],[0,2,6,8,12]]};
  function ruleSong(r,feel,s) {
    const role=partRoles.indexOf(r.role), length=Math.min(PHRASE,r.to-r.from+1), leadIn=(r.from-1)%4;
    const energy=feel==="busy"?90:feel==="groovy"?70:45, density=feel==="busy"?95:feel==="groovy"?55:r.role==="percussion"?40:10;
    // The short pre-roll keeps the harmony aligned with the four-bar cycle of the project.
    return create(documentStore.project.style,s,true,{bpm:documentStore.project.bpm,key:documentStore.project.key,mode:documentStore.project.mode,scheme:documentStore.project.scheme,harm:documentStore.project.harm,kit:documentStore.project.kit,
      groove:documentStore.project.groove===14&&feel!=="simple"?5:documentStore.project.groove, variant:3*(s%16)+(feel==="simple"?0:feel==="groovy"?1:2),
      dna:[documentStore.project.dna[0],energy,density,feel==="busy"?40:15,feel==="busy"?10:feel==="groovy"?45:85],
      len:length+leadIn,sections:[{id:role===4||feel==="busy"?"h":"v",start:0,bars:length+leadIn}]});
  }
  function hits(starts,bar,pitches,velocity) {
    return starts.flatMap((s,i)=>pitches.map(n=>[bar*16+s,n,(starts[i+1]??16)-s,velocity-(i?9:0)]));
  }
  function ruleNotes(r,feel,s) {
    const role=partRoles.indexOf(r.role), length=Math.min(PHRASE,r.to-r.from+1), skip=((r.from-1)%4)*16, random=rand(s);
    const mapped=r.track==="new"?{}:documentStore.project.tracks[r.track-1].map;
    const seen=new Set(), notes=ruleSong(r,feel,s).tracks[role].notes
      .map(n=>[Math.floor(n.s-skip),n.n,Math.max(1,Math.round(n.d)),clamp(Math.round(n.v*127),1,127)])
      // The crash of the generator is not a part of every kit, the open hat is.
      .map(n=>n[1]===49&&!mapped[49]?[n[0],46,1,n[3]]:n)
      .map(n=>r.role==="lead"&&n[1]>96?[n[0],n[1]-12,n[2],n[3]]:n)
      .filter(([s,n])=>s>=0&&s<length*16&&!seen.has(s+"/"+n)&&seen.add(s+"/"+n));
    const bars=range(length).map(b=>notes.filter(([s])=>Math.floor(s/16)===b));
    let result=notes;
    if(r.role==="chords"||r.role==="atmosphere") {
      const rhythm=pick(rhythms[feel],random), turn=Math.floor(random()*3);
      result=bars.flatMap((list,b)=>{
        const pitches=uniq(list.map(n=>n[1])).sort((a,c)=>a-c)
          .map((n,i)=>n+(feel==="bright"?12:0)+(i<turn?12:0)).map(n=>n>84?n-12:n);
        return hits(rhythm,b,uniq(pitches),feel==="calm"?58:72);
      });
    } else if(r.role==="bass") {
      // The bass follows the kicks that are already in the song.
      result=bars.flatMap((list,b)=>{
        const a=(r.from-1+b)*16;
        const kicks=uniq(documentStore.project.tracks.filter(l=>l.inst==="drum"&&!l.mute).flatMap(l=>l.notes)
          .filter(n=>(n.n===35||n.n===36)&&!n.muted&&n.s>=a&&n.s<a+16).map(n=>Math.floor(n.s-a))).sort((c,d)=>c-d);
        if(!kicks.length||!list.length)return list;
        const root=list[0][1], starts=feel==="simple"?[kicks[0],...kicks.filter(k=>k>=8).slice(0,1)]:
          [...kicks,...(feel==="busy"?[2,6,10,14]:[pick([7,10,14],random)])];
        return hits(uniq(starts).sort((c,d)=>c-d),b,[root],98)
          .map(([s,n,d,v])=>[s,feel!=="simple"&&s%16>=10?n+12:n,d,v]);
      });
    }
    // An option has room for 96 notes, the quietest hits go first.
    return result.sort((a,b)=>b[3]-a[3]).slice(0,96).map(([s,n,d,v])=>[s,n,Math.min(d,length*16-s),v]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  }
  function rulePlan(r) {
    const made=new Set(), first=seed();
    const list=ruleFeels[r.role].map((feel,i)=>{
      for(let k=0;k<24;k++) {
        const notes=ruleNotes(r,feel,(first+7919*(3*k+i))>>>0), print=notes.map(n=>n[0]+":"+n[1]).join();
        if(notes.length&&!made.has(print)){made.add(print);return {feel,notes};}
      }
      throw Error(t("Рушій не створив трьох різних варіантів. Спробуйте інші такти або партію.","The engine did not produce three different options. Try other bars or another part."));
    });
    return {options:list};
  }
  // One sound for all three options, so that the chosen part sounds as it did in the preview.
  function freshTrack(role) {
    const lane=create(documentStore.project.style,seed(),true,{bpm:documentStore.project.bpm,key:documentStore.project.key,mode:documentStore.project.mode,scheme:documentStore.project.scheme,harm:documentStore.project.harm,kit:documentStore.project.kit,len:4})
      .tracks[partRoles.indexOf(role)];
    return {...copy(lane),name:roleLabel(role),notes:[],takes:[]};
  }

  async function request(data) {
    if(pending)return;
    sync();
    const by=engine, remote=!rules(), {request:r,replaced}=shape(), stamp=coProducer.stamp(), prompt=draft.prompt.trim().replace(/\s+/g," ");
    if(remote&&(!data?.has("consent")||!canWrite(by)||!localDesk.profile().quota.remaining))return;
    const talk=remote?producerTalk.view("parts",by,data):null;
    if(talk&&!producerTalk.shown(data,talk)){say(coProducer.talkChanged(),true);consentKey++;return redraw();}
    drop();say("");last=null;coProducer.clearOutcome();
    try {
      if(prompt.length>400)throw Error(tr("Введіть коротке завдання"));
      validatePartRequest(documentStore.project,r);
    } catch(e){say(tr(e.message),true);return redraw();}
    pending="ask";redraw();
    try {
      const y={stamp,request:r,replaced,remote:null,newTrack:r.track==="new"?freshTrack(r.role):undefined};
      if(remote) {
        await localDesk.flush();
        if(!coProducer.sameProject(stamp))throw Error(stale());
        const row=localDesk.active();
        if(!row)throw Error(tr("Спочатку збережіть проєкт"));
        const {id,version}=row, wish=prompt||t("Напиши партію, що пасує до решти пісні.","Write a part that fits the rest of the song.");
        const result=await localDesk.api("parts","POST",{id,version,model:by,...coProducer.talkFields(by,"parts",talk),request:crypto.randomUUID(),part:r,prompt:wish});
        y.remote={id,version,model:by,token:result.token,wish,talk};
        if(!valid(y))throw Error(stale());
        if(result.model!==by||typeof result.token!=="string")throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
        y.plan=result.plan;
      } else y.plan=rulePlan(r);
      validateParts(y.plan,documentStore.project,r);
      if(remote)y.memo=producerTalk.remember(talk,y.remote.wish,[talkPart(r)]);
      options=y;
    } catch(e){say(tr(e.message),true);}
    finally {
      if(remote)await localDesk.refresh().catch(()=>{feedback+=tr(" Оновіть баланс.");});
      pending="";consentKey++;redraw();
      focusOn(options?"partOptions":"partStatus");
    }
  }
  function listen(index) {
    if(pending||!options)return;
    if(!valid(options))return redraw();
    const {request:r,plan,newTrack}=options, x=copy(documentStore.project);
    if(index!==null)applyPartOption(x,r,plan.options[index],newTrack&&copy(newTrack));
    previewPart(x,(r.from-1)*16,r.to*16);
  }
  async function choose(index) {
    const y=options;
    if(pending||!y)return;
    stop();
    pending="apply";redraw();
    try {
      if(!valid(y))throw Error(stale());
      if(rec?.state==="recording")throw Error(t("Завершіть запис перед застосуванням.","Finish recording before applying edits."));
      const {request:r,plan}=y;
      if(y.remote) {
        const {id,version,token,talk}=y.remote;
        const result=await localDesk.api("parts/approve","POST",{id,version,token,plan,...coProducer.talkField(talk)});
        if(!valid(y)||JSON.stringify(result.plan)!==JSON.stringify(plan))throw Error(stale());
      }
      const option=plan.options[index], name=roleLabel(r.role)+" · "+feelLabel(option.feel);
      const old=JSON.parse(y.stamp.state), before=documentStore.revision;
      options=null;
      commit("CoProducer · "+name,()=>{
        const track=applyPartOption(documentStore.project,r,option,y.newTrack&&copy(y.newTrack));
        editorSelection.reset(track);editorSettings.masterEdit=false;editorNavigation.pane="notes";editorNavigation.bar=r.from-1;
        written=[...written,{role:r.role,track,from:r.from,to:r.to}];
      });
      if(documentStore.revision!==before+1)throw Error(t("Партію не застосовано.","Part was not applied."));
      producerTalk.settle(y.memo,"applied",[talkPart({...r,track:editorSelection.track+1},option.feel)]);
      last={from:r.from,to:r.to};
      draft={...draft,from:String(r.from),to:String(r.to),track:String(editorSelection.track+1)};
      say("");coProducer.setOutcome(old);
    } catch(e){options=null;say(tr(e.message),true);}
    finally {
      pending="";consentKey++;redraw();
      focusOn($("partNext")?"partNext":"partSend");
    }
  }
  function reject() {
    if(pending||!options)return;
    producerTalk.settle(options.memo,"rejected");
    drop();say(tr("Відхилено без змін."));redraw();focusOn("partStatus");
  }

  // Song step by step: every section, in every section the parts in the order of partRoles.
  const stepKey=(z,role)=>z.from+"-"+z.to+"-"+role;
  const steps=()=>places().flatMap(z=>partRoles.map(role=>({...z,role,
    state:hasPart(role,z)?"done":song?.skipped.has(stepKey(z,role))?"skipped":"todo"})));
  function nextStep() {
    if(song)return steps().find(s=>s.state==="todo")||null;
    const role=last&&partRoles.find(k=>!hasPart(k,last));
    return role?{...last,role}:null;
  }
  const prepared=s=>s&&draft.role===s.role&&draft.from===String(s.from)&&draft.to===String(s.to);
  function prepare(s) {
    drop();
    draft={...emptyDraft(s.role),from:String(s.from),to:String(s.to)};
    formKey++;
    say(t("Підготовлено: ","Prepared: ")+roleLabel(s.role)+" · "+span(s)+". "+t("Перевірте запит і надішліть його самі.","Check the request and send it yourself."));
  }
  function next() {
    const s=nextStep();
    if(pending||!s)return;
    prepare(s);redraw();focusOn("partPrompt");
  }
  // The next step after a change in another form, for the selected clip or section.
  function offer(role) {
    if(pending)return;
    prepare({...place(),role});redraw();focusOn("partPrompt");
  }
  function songStep(action) {
    if(pending)return;
    if(action==="start")song={skipped:new Set()};
    if(action==="skip"&&song) {
      const s=nextStep();
      if(s)song.skipped.add(stepKey(s,s.role));
    }
    if(action==="stop"){song=last=null;drop();say(t("Зупинено. Вибрані партії залишилися в проєкті.","Stopped. The chosen parts stay in the project."));}
    const s=song&&nextStep();
    if(s)prepare(s);
    else if(song){drop();say(t("Кроків більше немає.","No steps left."));}
    redraw();focusOn(s?"partPrompt":"partStatus");
  }

  function edit(field,value) {
    if(pending||!Object.hasOwn(draft,field))return;
    draft[field]=value;
    if(field==="role")draft.track="";
    changed();
  }
  function setPlace(from,to) {
    if(pending)return;
    Object.assign(draft,{from:String(from),to:String(to)});
    changed();
  }
  function changed() {
    if(options){drop();say(t("Запит змінено. Підготуйте нові варіанти.","Request changed. Prepare new options."));}
    consentKey++;
    refresh();
  }
  function chooseEngine(value) {
    if(pending||value!=="rules"&&!canWrite(value))return;
    engine=value;picked=true;if(value!=="rules")coProducer.rememberModel(value);drop();say("");redraw();focusOn("partEngine");
  }

  function songView() {
    if(!song)return null;
    const all=steps(), at=nextStep(), left=all.filter(s=>s.state==="todo").length;
    const names={done:t("є","done"),skipped:t("пропущено","skipped"),current:t("зараз","now"),todo:t("далі","to do")};
    return {
      done:all.length-left, total:all.length,
      rows:places().map(z=>({from:z.from,to:z.to,label:z.label,parts:all.filter(s=>s.from===z.from).map(s=>{
        const state=at&&s.from===at.from&&s.role===at.role?"current":s.state;
        return {label:roleLabel(s.role),state,note:names[state]};
      })})),
    };
  }
  function view() {
    const {request:r,list,replaced}=shape(), remote=!rules(), quota=remote?localDesk.profile().quota:null;
    const s=nextStep(), available=!remote||canWrite(engine), clip=selectedClip(), talk=remote?producerTalk.view("parts",engine):null;
    const rangeText=Number.isInteger(r.from)&&Number.isInteger(r.to)?span(r):"";
    return {
      pending:!!pending, status:pending==="ask"?t("Готую три варіанти…","Preparing three options…"):pending?t("Застосовую…","Applying…"):feedback,
      outcome:coProducer.outcomeView(), error:isError&&!pending, formKey, consentKey, last:bars(documentStore.project), rangeText,
      request:r, replaced, prompt:draft.prompt, roles:partRoles.map(k=>[k,roleLabel(k)]),
      // What is half typed must stay in the field.
      from:draft.from===""?String(r.from):draft.from, to:draft.to===""?String(r.to):draft.to,
      places:[...(clip?[clip]:[]),...places()].map(z=>({...z,active:z.from===r.from&&z.to===r.to})),
      tracks:[["new",tr("Нова доріжка")],...list.map(n=>{
        const count=notesIn(documentStore.project.tracks[n-1],r);
        return [String(n),n+" · "+documentStore.project.tracks[n-1].name+(count?" · "+t("переписати, нот: ","rewrite, notes: ")+count:"")];
      })],
      remote:remote?{remaining:quota.remaining,daily:quota.daily,consent:coProducer.consentText(engine,"parts",span(r).toLowerCase(),talk)}:null, talk,
      disabled:!!pending||remote&&(!available||!quota.remaining),
      submit:!available?tr("Рушій недоступний"):remote&&!quota.remaining?tr("Кредити вичерпано"):
        (options?t("Ще варіанти","More options"):t("Показати три варіанти","Show three options"))+(remote?" · "+tr("1 кр."):" · 0 "+t("кр.","cr.")),
      options:!options?null:{
        title:roleLabel(options.request.role)+" · "+span(options.request),
        replaced:options.replaced, rules:!options.remote, model:options.remote?coProducer.modelName(options.remote.model):"", phrase:Math.min(PHRASE,options.request.to-options.request.from+1),
        color:colors[partRoles.indexOf(options.request.role)], drum:["drums","percussion"].includes(options.request.role),
        // Two options may have the same feel.
        items:options.plan.options.map((o,i)=>({name:i+1+". "+feelLabel(o.feel),notes:o.notes.map(([s,n,d,v])=>({s,n,d,v:v/127})),
          low:pitch(Math.min(...o.notes.map(n=>n[1]))),high:pitch(Math.max(...o.notes.map(n=>n[1])))})),
      },
      next:options||pending||!s||prepared(s)?null:roleLabel(s.role)+" · "+span(s),
      song:songView(),
    };
  }
  // The model chosen for the other tasks stays until another one is chosen here.
  function show(model) {
    if(!picked&&model&&model!=="rules"&&canWrite(model))engine=model;
    shown=true;say("");redraw();
  }
  function hide() {
    if(!shown)return;
    shown=false;drop();say("");
  }
  return {
    get shown() {return shown;}, get engine() {return engine;}, busy:()=>!!pending, local:rules,
    // The song step by step has a step of its own now.
    get guided() {return !!song&&!!nextStep();},
    show,hide,sync,view,edit,setPlace,chooseEngine,request,listen,choose,reject,next,offer,songStep,tell:text=>say(text),
  };
})();

export { producerParts };
