import { localDesk } from './account.js';
import { previewPart } from './audio.js';
import { coProducer } from './coproducer.js';
import { current } from './editor.js';
import { language, tr } from './i18n.js';
import { commit, rec } from './io.js';
import { clamp, colors, copy, create, range, sectionLabel, seed, uniq } from './music.js';
import { applyPartOption, bars, partBars, partRoles, pick, pitch, rand, validatePartRequest, validateParts } from './offline-core.ts';
import { drawIn } from './stage.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, hosted } from './state.js';
import { heardOption, tryOn } from './trial.js';

// A part of the song in three options. The options come from a model through the server or from the
// built-in generator. The project changes only in choose(), with one commit. What was asked and which options are
// on the screen is kept by the chat, see producer-chat.js.
const producerParts = (() => {
  const PIECE=16, PHRASE=4;
  const t=(uk,en)=>language==="en"?en:uk;
  // New tracks made from options here, for a role that a person may change later.
  let written=[], owner=null;
  const roleLabel=role=>coProducer.focusLabels()[role];
  const feelLabel=feel=>({simple:t("Простий","Simple"),groovy:t("Грувовий","Groovy"),busy:t("Насичений","Busy"),
    calm:t("Спокійний","Calm"),tense:t("Напружений","Tense"),bright:t("Світлий","Bright")})[feel];
  const phraseOf=r=>Math.min(PHRASE,r.to-r.from+1);
  const span=r=>r.from===r.to?tr("Такт ")+r.from:tr("Такти ")+r.from+"–"+r.to;
  const stale=()=>t("Проєкт змінився. Ці варіанти вже не діють, підготуйте нові.","The project changed. These options no longer apply, prepare new ones.");
  // For the song step by step: sections in pieces of at most 16 bars.
  function places() {
    return documentStore.project.sections.flatMap(z=>range(Math.ceil(z.bars/PIECE)).map(i=>({
      from:z.start+i*PIECE+1, to:z.start+Math.min(z.bars,(i+1)*PIECE), label:z.title||sectionLabel(z)
    })));
  }
  // Without named bars a part is for the whole song: the bars where this part already plays, or for a new one everything
  // between the intro and the outro.
  function whole(role,track,drums) {
    const {tracks,sections}=documentStore.project, plays=(lane,i)=>!lane.lock&&lane.inst!=="audio"&&(lane.inst==="drum")===drums&&
      (track?i+1===track:lane.kind===partRoles.indexOf(role))&&lane.notes.some(n=>!n.src);
    const lane=plays(current(),editorSelection.track)?current():tracks.find(plays);
    if(lane) {
      const starts=lane.notes.filter(n=>!n.src).map(n=>Math.floor(n.s/16)+1);
      return {from:starts.reduce((a,b)=>Math.min(a,b)),to:starts.reduce((a,b)=>Math.max(a,b))};
    }
    const inner=sections.filter(z=>z.plain||z.id!=="i"&&z.id!=="f"), list=inner.length&&role!=="atmosphere"?inner:sections;
    return {from:list[0].start+1,to:list.at(-1).start+list.at(-1).bars};
  }
  // A note belongs to the bars where it begins, as in the shared checks.
  const notesIn=(lane,r)=>lane.notes.filter(n=>!n.src&&n.s>=(r.from-1)*16&&n.s<r.to*16).length;
  function hasPart(role,r) {
    if(owner!==documentStore.project.id){owner=documentStore.project.id;written=[];}
    const {tracks}=documentStore.project;
    return tracks.some(lane=>lane.kind===partRoles.indexOf(role)&&lane.inst!=="audio"&&notesIn(lane,r))||
      written.some(w=>w.role===role&&tracks[w.track]&&w.from<=r.to&&w.to>=r.from&&notesIn(tracks[w.track],r));
  }
  // Makes a full request from a wish that names only a role. Bars without notes get a new part, notes are rewritten.
  // `cut`: the chosen place is longer than one request.
  function fit({role,track,from,to,mode}) {
    const {project}=documentStore, last=bars(project), drums=role==="drums"||role==="percussion", auto=from?{from,to:to??from}:whole(role,track,drums);
    const start=clamp(auto.from,1,last), end=clamp(auto.to,start,last), r={role,from:start,to:Math.min(end,start+partBars-1)};
    const make=track=>({track,role,from:r.from,to:r.to,mode:track!=="new"&&notesIn(project.tracks[track-1],r)?"replace":"add"});
    const allowed=request=>{try{return !!validatePartRequest(project,request);}catch{return false;}};
    const list=project.tracks.flatMap((lane,i)=>!lane.lock&&lane.inst!=="audio"&&(lane.inst==="drum")===drums&&allowed(make(i+1))?[i+1]:[]);
    let chosen=track??"";
    if(chosen!=="new"&&!list.includes(chosen)) {
      // A second bass or beat over the first one is a mess, so without a clear "add" the present one is written anew.
      const own=list.filter(n=>project.tracks[n-1].kind===partRoles.indexOf(role)), selected=editorSelection.track+1;
      const free=n=>!notesIn(project.tracks[n-1],r);
      chosen=mode==="add"?own.find(free):mode==="replace"&&!own.includes(selected)?own.find(n=>!free(n))??own[0]:own.includes(selected)?selected:own.find(free)??(role==="drums"||role==="bass"?own[0]:undefined);
      chosen??="new";
    }
    const request=make(chosen);
    return {request,cut:end>r.to,replaced:request.mode==="replace"?notesIn(project.tracks[chosen-1],r):0};
  }
  function valid(y,quick=false) {
    // The request names its own bars and track, so a click elsewhere must not lose options that cost a credit.
    if(!y||!coProducer.sameProject(y.stamp,quick))return false;
    const row=y.remote&&hosted&&localDesk.active();
    return !y.remote||row?.id===y.remote.id&&row.version===y.remote.version;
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

  // Three options for one request. Without a model the rules write them, on this computer and for no credits.
  async function options({request:r,replaced},{model="",wish="",talk=null,signal}={}) {
    validatePartRequest(documentStore.project,r);
    const y={stamp:coProducer.stamp(),request:r,replaced,remote:null,newTrack:r.track==="new"?freshTrack(r.role):undefined};
    if(!model)y.plan=rulePlan(r);
    else {
      await localDesk.flush();
      if(!coProducer.sameProject(y.stamp))throw Error(stale());
      const row=localDesk.active();
      if(!row)throw Error(tr("Спочатку збережіть проєкт"));
      const {id,version}=row, prompt=wish||t("Напиши партію, що пасує до решти пісні.","Write a part that fits the rest of the song.");
      const result=await localDesk.api("parts","POST",{id,version,model,...coProducer.talkFields(model,"parts",talk),request:crypto.randomUUID(),part:r,prompt},signal);
      y.remote={id,version,model,token:result.token,wish:prompt,talk};
      if(!valid(y))throw Error(stale());
      if(result.model!==model||typeof result.token!=="string")throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
      y.plan=result.plan;
    }
    validateParts(y.plan,documentStore.project,r);
    return y;
  }
  // Without a number: the song as it is now.
  function listen(y,index) {
    if(!valid(y))return false;
    const {request:r,plan,newTrack}=y, x=copy(documentStore.project);
    const track=index===null?-1:applyPartOption(x,r,plan.options[index],newTrack&&copy(newTrack));
    previewPart(x,(r.from-1)*16,r.to*16);
    tryOn({x,options:y,index:index??-1,track,start:r.from-1,bars:r.to-r.from+1,phrase:phraseOf(r),name:index===null?"":feelLabel(plan.options[index].feel)});
    return true;
  }
  // Returns the track that has the part now, one-based, and the character of the chosen option.
  async function choose(y,index) {
    if(!valid(y))throw Error(stale());
    if(rec?.state==="recording")throw Error(t("Завершіть запис перед застосуванням.","Finish recording before applying edits."));
    const {request:r,plan}=y;
    if(y.remote) {
      const {id,version,token,talk}=y.remote;
      const result=await localDesk.api("parts/approve","POST",{id,version,token,plan,...coProducer.talkField(talk)});
      if(!valid(y)||JSON.stringify(result.plan)!==JSON.stringify(plan))throw Error(stale());
    }
    const option=plan.options[index], before=documentStore.revision;
    commit("CoProducer · "+roleLabel(r.role)+" · "+feelLabel(option.feel),()=>{
      const track=applyPartOption(documentStore.project,r,option,y.newTrack&&copy(y.newTrack));
      editorSelection.reset(track);editorSettings.masterEdit=false;editorNavigation.pane="notes";editorNavigation.bar=r.from-1;
      hasPart(r.role,r);
      written=[...written,{role:r.role,track,from:r.from,to:r.to}];
    });
    if(documentStore.revision!==before+1)throw Error(t("Партію не застосовано.","Part was not applied."));
    drawIn(editorSelection.track,r.from-1,r.to);
    return {track:editorSelection.track+1,feel:option.feel};
  }
  // What the cards of the options show.
  function view(y) {
    const {request:r,plan,remote,replaced}=y;
    return {
      title:roleLabel(r.role)+" · "+span(r), replaced, rules:!remote, model:remote?coProducer.modelName(remote.model):"", phrase:phraseOf(r),heard:heardOption(y),
      color:colors[partRoles.indexOf(r.role)], drum:["drums","percussion"].includes(r.role),
      target:r.track==="new"?tr("Нова доріжка"):r.track+" · "+(documentStore.project.tracks[r.track-1]?.name??""),
      // Two options may have the same feel.
      items:plan.options.map((o,i)=>({name:i+1+". "+feelLabel(o.feel),notes:o.notes.map(([s,n,d,v])=>({s,n,d,v:v/127})),
        low:pitch(Math.min(...o.notes.map(n=>n[1]))),high:pitch(Math.max(...o.notes.map(n=>n[1])))})),
    };
  }
  // Song step by step: every section, in every section the parts in the order of partRoles.
  const stepKey=(z,role)=>z.from+"-"+z.to+"-"+role;
  const songSteps=skipped=>places().flatMap(z=>partRoles.map(role=>({...z,role,key:stepKey(z,role),
    state:hasPart(role,z)?"done":skipped.has(stepKey(z,role))?"skipped":"todo"})));
  function songView(skipped) {
    const all=songSteps(skipped), at=all.find(s=>s.state==="todo")??null, left=all.filter(s=>s.state==="todo").length;
    const names={done:t("є","done"),skipped:t("пропущено","skipped"),current:t("зараз","now"),todo:t("далі","to do")};
    return {done:all.length-left,total:all.length,next:at?roleLabel(at.role)+" · "+span(at):"",rows:places().map(z=>({
      from:z.from,to:z.to,label:z.label,parts:all.filter(s=>s.from===z.from&&s.to===z.to).map(s=>{
        const state=s===at?"current":s.state;
        return {label:roleLabel(s.role),state,note:names[state]};
      }),
    }))};
  }
  return {fit,options,valid,listen,choose,view,songSteps,songView,stale,span,roleLabel,feelLabel};
})();

export { producerParts };
