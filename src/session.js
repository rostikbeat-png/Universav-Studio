import { refreshViewport } from './workspace.js';
import { archiveCodec } from './archive.js';
import { localDesk } from './account.js';
import { b64, bounce, bytes, context } from './audio.js';
import { editRegion, midiRegions } from './desk.js';
import { language, tr } from './i18n.js';
import { addAsset, commit, importFiles, rec, switchTo } from './io.js';
import { $, blankProject, copy, track } from './music.js';
import { audioWav, bars, projectSecs, unit } from './offline-core.ts';
import { resetPick } from './roll.js';
import { documentStore, editorNavigation, editorSelection, homeState, hosted, layoutState,
  playbackState } from './state.js';
import { fail, goBar, modal, notify } from './ui.js';

const txt=(uk,en)=>language==='en'?en:uk;
let customCycle=null;
function resetSessionView(){homeState.clipMode='';customCycle=null;}
function journal(){
  modal(txt('Нотатки проєкту','Project notes'),'<studio-notes style="display:contents"></studio-notes>');
}
function cycleDialog(){
  modal(txt('Межі циклу · такти','Loop range · bars'),'<studio-loop-range style="display:contents"></studio-loop-range>');
}
function activateRange(a,b){
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>b||b>bars(documentStore.project))return $('err').textContent=txt('Перевір межі','Invalid range');
  customCycle=[a,b];$('modal').close();layoutState.loopMode='range';playbackState.loop=true;
  goBar(a-1);
}
function clipAction(i,j,at){
  const t=documentStore.project.tracks[i],audio=t.inst==='audio',r=audio?t.notes[j]:midiRegions(t)[j];
  const a=audio?r.s:r.start*16,b=a+(audio?r.d:r.bars*16);
  const inside=n=>audio?n===r:n.s>=a&&n.s<b;
  const notes=t.notes.filter(inside);
  if(t.lock)return notify(tr('Доріжку заблоковано'));
  if(homeState.clipMode==='mute'){
    if(!notes.length)return;
    const mute=!notes.every(n=>n.muted);
    commit(txt('Звук кліпу','Clip mute'),()=>notes.forEach(n=>{if(mute)n.muted=true;else delete n.muted;}));
  }else if(homeState.clipMode==='cut'){
    if(at*16<=a||at*16>=b)return notify(txt('Обери межу такту всередині кліпу','Choose a bar boundary inside the clip'));
    editorSelection.track=i;editorNavigation.bar=at;playbackState.cursor=at*16;editorSelection.clip=audio?j:0;
    editRegion('split');
  }
}
function sessionKeys(e){
  if(e.ctrlKey||e.altKey||e.metaKey||editorNavigation.tab!=='studio')return;
  const k=e.code==='KeyC'?'cut':e.code==='KeyM'&&e.shiftKey?'mute':'';
  if(k||e.key==='Escape'&&homeState.clipMode){homeState.clipMode=k===homeState.clipMode?'':k;refreshViewport();return true;}
}
function timelineHistory(){
  modal(txt('Історія сеансу','Session history'),'<studio-session-history style="display:contents"></studio-session-history>');
}
let vstTrack=0;
const vstNames=()=>hosted&&localDesk.profile()?.vst||[];
function vstPanel(index){
  vstTrack=index;
  modal(vstNames().length?'VST3 · '+documentStore.project.tracks[index].name:'VST3','<studio-vst style="display:contents"></studio-vst>');
}
function vstDialog(){
  return {names:vstNames(),kinds:documentStore.project.tracks[vstTrack].inst==='audio'?{effect:'FX'}:{instrument:'MIDI → VST3',effect:'FX'}};
}
async function renderVst(plugin,kind){
  const index=vstTrack,lane=documentStore.project.tracks[index],name=vstNames()[plugin],dialog=$('modal').querySelector('studio-vst');
  const project=documentStore.project,stamp=documentStore.revision,valid=()=>documentStore.project===project&&documentStore.revision===stamp&&dialog.isConnected&&$('modal').open&&project.tracks[index]===lane&&!lane.lock;
  if(!valid())throw Error(tr('Доріжку заблоковано'));
  const duration=projectSecs(documentStore.project)+2;
  if(duration>110||documentStore.project.tracks.length>=80)throw Error('VST3 · 110 s / 80 tracks');
  if(!localDesk.fits(documentStore.project,duration*192000))throw Error(txt('Перевищено розмір проєкту','Project size limit'));
  const body={kind,plugin,duration};
  if(kind==='instrument'){
    body.notes=lane.notes.filter(n=>!n.muted&&n.v>0).map(n=>{
      const s=n.s+(Number.isInteger(n.s)&&n.s%2?documentStore.project.swing:0);
      return [n.n,s*unit(documentStore.project),Math.min((s+n.d)*unit(documentStore.project),duration),n.v];
    });
  }else{
    const x=copy(documentStore.project);x.master.rack=[];x.master.vol=1;delete x.master.curves;
    body.audio=b64(new Uint8Array(audioWav(await bounce(x,index,true,2),16)));
  }
  if(!valid())return;
  const response=await localDesk.api('vst','POST',body);
  if(!valid())return;
  const asset=await addAsset(name+'.wav',bytes(response.audio),{valid});
  if(!asset||!valid())return;
  $('modal').close();
  commit('VST3 · '+name,()=>{
    const t=track(7,(lane.name+' · '+name).slice(0,125),'audio');
    t.rack=[];t.vol=kind==='effect'?1:lane.vol;t.pan=kind==='effect'?0:lane.pan;
    t.cut=20000;t.solo=lane.solo;lane.mute=true;lane.solo=false;
    t.notes=[{n:60,v:1,s:0,d:bars(documentStore.project)*16,src:asset.id,shift:0,sync:false}];
    editorSelection.track=documentStore.project.tracks.push(t)-1;editorSelection.clip=0;editorNavigation.pane='audio';editorNavigation.panelState='both';resetPick();
  });
}

function openStems(){
  const input=document.createElement('input');
  input.type='file';input.multiple=true;input.accept='.wav,.flac,.mp3,.ogg,.m4a,.webm,.mp4,.mov,.zip';
  input.onchange=()=>{if(input.files.length)importStems([...input.files]).catch(fail);};
  input.click();
}
async function importStems(files){
  if(rec?.state==='recording')throw Error(tr('Завершіть запис'));
  if(hosted)await localDesk.flush();
  const original=documentStore.project,initial=documentStore.revision,home=editorNavigation.tab==='projects',x=home?blankProject():documentStore.project;
  const start=home?0:editorNavigation.bar*16,entries=[];
  const valid=()=>documentStore.project===original&&initial===documentStore.revision&&home===(editorNavigation.tab==='projects');
  const audio=/\.(wav|mp3|flac|ogg|m4a|webm|mov|mp4)$/i;
  let bytesTotal=0;
  const allowed=(name,size)=>{
    if(!audio.test(name)||name.includes('__MACOSX'))return false;
    bytesTotal+=size;
    if(bytesTotal>180e6)throw Error('180 MB max');
    return true;
  };
  for(const file of files){
    if(file.size>180e6)throw Error('180 MB max');
    if(/\.zip$/i.test(file.name)){
      const content=archiveCodec.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:o=>allowed(o.name,o.originalSize)});
      entries.push(...Object.entries(content));
    }else if(allowed(file.name,file.size))entries.push([file.name,new Uint8Array(await file.arrayBuffer())]);
  }
  if(!entries.length||entries.length+x.tracks.length>80)throw Error(txt('Перевір формат файлів і ліміт 80 доріжок','Check audio format and 80 track limit'));
  const ready=[];let end=bars(x),size=0;
  for(let [path,bytes] of entries){
    const name=path.split(/[\\/]/).pop().slice(0,160);
    notify(txt('Імпорт ','Import ')+(ready.length+1)+' / '+entries.length);
    const decoded=await context().decodeAudioData(bytes.slice().buffer);
    if(!valid())throw Error(txt('Проєкт змінився','Project changed'));
    if(/\.(webm|mp4|mov)$/i.test(name))bytes=new Uint8Array(audioWav(decoded));
    size+=bytes.length+2048;
    if(hosted&&!localDesk.fits(x,size))throw Error(txt('Для цих стемів не вистачає місця на сервері. Видаліть непотрібні проєкти або відкрийте офлайн-версію.','Not enough space on the server for these stems. Delete projects you do not need or use offline mode.'));
    end=Math.max(end,Math.ceil((start+decoded.duration/unit(x))/16));
    if(end>512)throw Error(tr('Довше ніж 512 тактів'));
    ready.push({name,decoded,bytes});
  }
  const tracks=[];
  for(const {name,decoded,bytes} of ready){
    const source=await addAsset(name,bytes,{valid,buffer:decoded});
    if(!source||!valid())throw Error(txt('Проєкт змінився','Project changed'));
    const t=track(6+(tracks.length%2),name.replace(/\.[^.]+$/,''),'audio');
    t.notes=[{s:start,d:decoded.duration/unit(x),n:60,v:1,src:source.id,sync:false,shift:0}];
    t.cut=20000;t.rack=[];t.vol=.85;
    tracks.push(t);
  }
  if(home){x.name=tracks[0].name.slice(0,110)||x.name;switchTo(x,[],false);}
  commit(txt('Імпорт стемів','Import stems'),()=>{
    documentStore.project.sections.at(-1).bars+=end-bars(documentStore.project);
    editorSelection.track=documentStore.project.tracks.length;documentStore.project.tracks.push(...tracks);
    editorSelection.clip=0;editorNavigation.pane='audio';editorNavigation.tab='studio';resetPick();
  });
  document.querySelectorAll('.trackRow:not(.ruler)')[editorSelection.track]?.scrollIntoView({block:'nearest'});
  notify(txt('Додано доріжок · ','Tracks added · ')+tracks.length);
}
document.addEventListener('dragover',e=>{
  if(e.dataTransfer?.types.includes('Files')&&$('main'))e.preventDefault();
});
document.addEventListener('drop',e=>{
  if(!e.dataTransfer?.files.length||!$('main'))return;
  e.preventDefault();
  if($('modal').open)return;
  const files=[...e.dataTransfer.files];
  if(files.some(f=>/\.(midi?|json)$/i.test(f.name)))importFiles({files}).catch(fail);
  else importStems(files).catch(fail);
});

export { activateRange, clipAction, customCycle, cycleDialog, journal, openStems, renderVst, resetSessionView,
  sessionKeys, timelineHistory, txt, vstDialog, vstPanel };
