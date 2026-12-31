import { refreshProject, refreshViewport } from './workspace.js';
import { archiveCodec } from './archive.js';
import { localDesk } from './account.js';
import { b64, bounce, bytes, context, previewPart } from './audio.js';
import { editRegion, midiRegions } from './desk.js';
import { timerLabel } from './desktop.js';
import { language, locale, tr } from './i18n.js';
import { addAsset, changeRow, commit, download, importFiles, offlineFailures, projectFile,
  projectRows, rec, switchTo } from './io.js';
import { $, blankProject, copy, track, uid } from './music.js';
import { audioWav, bars, keys, projectSecs, unit } from './offline-core.ts';
import { openProject } from './panels.js';
import { resetPick } from './roll.js';
import { documentStore, editorNavigation, editorSelection, homeState, hosted, layoutState,
  playbackState, sessionState } from './state.js';
import { fail, goBar, modal, notify } from './ui.js';

const txt=(uk,en)=>language==='en'?en:uk;
let shelfSearch='',
  shelfRows=[];
function homeHero() {
  return '<studio-home-tools style="display:contents"></studio-home-tools>';
}
function shelfMap(r){
  const lanes=r.preview?.lanes||r.x?.tracks.slice(0,20).map(t=>{
    const bits=new Uint8Array(128);
    for(const n of t.notes)bits.fill(1,Math.floor(n.s*8/r.bars),Math.ceil((n.s+n.d)*8/r.bars));
    return [t.kind,bits.join('')];
  })||[];
  const x=r.x||r.preview;
  return {
    id: r.id, name: r.name, tracks: r.tracks, lanes,
    current: documentStore.active && (hosted ? localDesk.active()?.id : documentStore.project.id) === r.id,
    shared: !!r.shared, unsaved: offlineFailures.has(r.id),
    key: x ? keys[x.key] + (x.mode === 'minor' ? ' min' : ' maj') : '',
    bpm: +r.bpm.toFixed(2), duration: timerLabel(r.bars * 240 / r.bpm),
    updated: new Date(r.updated || 0).toLocaleString(locale(), {dateStyle:'short', timeStyle:'short'}),
  };
}
function shelf(rows){
  shelfRows=rows||sessionState.projects.map(({x,updated})=>({x,id:x.id,name:x.name,bpm:x.bpm,bars:bars(x),tracks:x.tracks.length,updated}));
  return `<studio-home-filters style="display:contents"></studio-home-filters>
    <studio-project-cards style="display:contents"></studio-project-cards>`;
}
function filterHome(query){
  shelfSearch=query;
  const term=query.trim().toLowerCase();
  const order=shelfRows.map((r,i)=>i).sort((a,b)=>homeState.shelfSort==='name'?shelfRows[a].name.localeCompare(shelfRows[b].name,locale()):shelfRows[b][homeState.shelfSort]-shelfRows[a][homeState.shelfSort]);
  const positions = new Map(order.map((index, rank) => [index, rank + 1]));
  let count=0;
  for(const el of document.querySelectorAll('.sessionRow')){
    const i=+el.dataset.index;
    const match=shelfRows[i].name.toLowerCase().includes(term);
    el.style.display=match?'':'none';
    el.style.order=positions.get(i);
    count+=Number(match);
  }
  if($('found'))$('found').textContent=count+' / '+order.length;
}
async function shelfDo(i,op){
  const r=shelfRows[i],id=r.id;
  if(hosted){
    if(op==='open')return localDesk.open(id);
    if(op==='preview')return localDesk.preview(id);
    if(op==='trash'||op==='rename')return localDesk.edit(id,op==='trash');
    await localDesk.flush();
    if(op==='json')return download(r.name+'.json',await localDesk.exportFile(id),'application/json');
    const copyRow=await localDesk.api('library/copy','POST',{id,version:r.version,english:language==='en'});
    await localDesk.reloadRows();
    return localDesk.open(copyRow.id);
  }
  const pos=sessionState.projects.findIndex(o=>o.id===id);
  if(pos<0)return;
  if(op==='open')return openProject(pos);
  if(op==='json')return download(r.name+'.json',projectFile(r.x),'application/json');
  if(op==='preview')return previewPart(r.x,0,Math.min(64,bars(r.x)*16));
  if(op==='copy'){
    const x=copy(r.x);x.id=uid();x.name=x.name.slice(0,130)+tr(" · копія");
    return switchTo(x);
  }
  if(op==='rename'){
    const name=prompt(tr("Назва проєкту"),r.name)?.trim().slice(0,140);
    if(!name)return;
    await changeRow(id,row=>({...row,x:{...row.x,name},updated:Date.now()}));
    if(documentStore.project.id===id) documentStore.project.name=name;
  }else if(op==='trash'){
    if(!confirm(txt('Перемістити в кошик? ','Move to trash? ')+r.name))return;
    await changeRow(id,row=>({...row,removed:Date.now()}));
    if(documentStore.project.id===id) documentStore.close(blankProject());
  }
  refreshProject();
}
let binRows=[];
async function showBin(){
  binRows=hosted?await localDesk.api('library/bin','POST',{}):homeState.archived;
  modal(txt('Кошик','Trash'),'<studio-trash style="display:contents"></studio-trash>');
}
async function binAction(r,purge){
  if(purge&&!confirm(txt('Видалити назавжди? ','Delete permanently? ')+(r.x?.name||r.name)))return;
  if(hosted){
    await localDesk.api('library/'+(purge?'purge':'restore'),'POST',{id:r.id});
    await localDesk.reloadRows();
  }else{
    if(purge){
      if(!await projectRows.purge(r.id))
        throw Error(txt('Проєкт уже відновлено в іншій вкладці.','The project was already restored in another tab.'));
      homeState.archived=homeState.archived.filter(o=>o.id!==r.id);
    }else await changeRow(r.id,({removed,...row})=>({...row,updated:Date.now()}));
    refreshProject();
  }
  $('modal').close();
}

let customCycle=null;
function resetSessionView(){homeState.clipMode='';customCycle=null;}
function journal(){
  modal(txt('Нотатки проєкту','Project notes'),'<studio-notes style="display:contents"></studio-notes>');
}
// Who may edit the open project, or null when only a copy can be shared.
let shareMembers=null;
async function sharing(op='members',email=''){
  let members=null;
  if(hosted){
    await localDesk.flush();
    const id=localDesk.active()?.id;
    if(id&&!localDesk.rows().find(r=>r.id===id)?.shared){
      members=await localDesk.api('library/'+op,'POST',{id,email});
      if(id!==localDesk.active()?.id)return;
    }
  }
  shareMembers=members;
  modal(tr('Поділитися проєктом'),'<studio-share style="display:contents"></studio-share>');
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
    body.audio=b64(new Uint8Array(audioWav(await bounce(x,index,true),16)));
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

export { activateRange, binAction, binRows, clipAction, customCycle, cycleDialog, filterHome,
  homeHero, journal, openStems, renderVst, resetSessionView, sessionKeys, shareMembers, sharing,
  shelf, shelfDo, shelfMap, shelfRows, shelfSearch, showBin, timelineHistory, txt, vstDialog,
  vstPanel };
