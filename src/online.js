import { refreshProject } from './workspace.js';
import { localDesk } from './account.js';
import { context, decoded, preview, previewNode } from './audio.js';
import { previewTicket, stopSound } from './desk.js';
import { current, guard } from './editor.js';
import { tr } from './i18n.js';
import { addAsset, place, projectData } from './io.js';
import { $, bank } from './music.js';
import { pitch } from './offline-core.ts';
import { assign } from './panels.js';
import { producerSounds } from './producer-sounds.js';
import { browserState, documentStore, editorNavigation, hosted, soundSource } from './state.js';
import { notify } from './ui.js';

// Online search is intentionally independent of the arrangement and asset bank.
let onlineSource = "vcsl",
  onlineImporting = false;
const onlineSources = {vcsl:"VCSL · CC0",stargate:"Stargate · CC0",openverse:"Openverse · CC0"};
const onlineStates = Object.fromEntries(Object.keys(onlineSources).map(k=>[k,{draft:"",q:"",items:[],page:1,pages:1,total:0,done:false,busy:false,error:"",notice:""}]));
let onlinePreview = null;
const onlineState = () => onlineStates[onlineSource];
const remoteText = (value,max=240) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,max) : "";
function safeSoundUrl(value) {
  try {
    const url=new URL(value);
    if(url.protocol==="https:" && !url.username && !url.password) return url.href;
  } catch {}
  return "";
}
function cleanOnlineSound(e, source) {
  if(!e || e.source!==source || !Object.hasOwn(onlineSources,source) || !/^cc0(?: 1\.0)?$/i.test(e.license)) return null;
  const id=remoteText(e.id,500), name=remoteText(e.name), sourceUrl=safeSoundUrl(e.sourceUrl);
  if(!id || id!==e.id || !name || !sourceUrl) return null;
  return {id,name,source,sourceUrl,creator:remoteText(e.creator),license:"CC0 1.0",
    licenseUrl:safeSoundUrl(e.licenseUrl),category:remoteText(e.category),
    duration:Number.isFinite(e.duration)&&e.duration>0?e.duration:null,
    n:Number.isInteger(e.n)&&e.n>=0&&e.n<=127?e.n:null,
    format:/^(wav|mp3|ogg|flac|m4a)$/i.test(e.format)?String(e.format).toUpperCase():"",
    size:Number.isFinite(e.size)&&e.size>0?e.size:null,
    available:e.available===true};
}
function setSoundMode(mode) {
  if(mode===soundSource.soundMode)return;
  stopSound();
  soundSource.soundMode=mode==="online"?"online":"local";
  refreshProject();
}
function onlinePanel(rail) {
  const tag = rail ? 'studio-online-rail' : 'studio-online';
  return '<' + tag + ' style="display:contents"></' + tag + '>';
}
function selectOnlineSource(source) {
  if(!Object.hasOwn(onlineSources,source)||source===onlineSource)return;
  stopSound();onlineSource=source;refreshProject();
}
function quickOnlineSearch(q){
  if(onlineState().busy)return;
  onlineState().draft=q;if($("remoteSearch"))$("remoteSearch").value=q;
  searchOnlineSounds(1,true);
}
const onlineSession = () => localDesk?.profile()?.id;
function onlineError(e) {
  if(e?.status===429)return "Забагато запитів. Спробуйте за хвилину.";
  if([401,403].includes(e?.status))return "Сеанс змінився. Увійдіть знову.";
  if(e?.status===404)return "Посилання на семпл застаріло. Повторіть пошук.";
  if(e?.status===400)return "Перевірте пошуковий запит. Шукайте інструменти або звукові ефекти.";
  return "Онлайн-каталог недоступний. Повторіть спробу або скористайтеся локальними звуками.";
}
async function searchOnlineSounds(page, fresh) {
  const source=onlineSource, s=onlineState(), who=onlineSession();
  if(!hosted||!who||s.busy)return;
  const q=(fresh?s.draft:s.q).trim(), wanted=fresh?1:page;
  if(source==="openverse"&&!q){s.error="Введіть назву звукового ефекту.";paintOnlineSounds();return;}
  stopSound();
  s.busy=true;s.error="";
  if(fresh){s.q=q;s.page=1;s.items=[];s.done=false;s.notice="";}
  paintOnlineSounds();
  try {
    const result=await localDesk.api("sounds/search","POST",{q,source,page:wanted});
    if(who!==onlineSession())return;
    if(!Array.isArray(result.items))throw Error("Invalid catalog response");
    s.items=result.items.slice(0,100).map(e=>cleanOnlineSound(e,source)).filter(Boolean);
    s.page=Number.isInteger(result.page)&&result.page>0?result.page:wanted;
    s.pages=Number.isInteger(result.pages)&&result.pages>0?result.pages:1;
    s.total=Number.isInteger(result.total)&&result.total>=0?result.total:null;
    s.notice=remoteText(result.notice,600);s.done=true;
  } catch(e) {if(who===onlineSession())s.error=onlineError(e);}
  finally{s.busy=false;if(source===onlineSource)paintOnlineSounds(true);}
}
function paintOnlineSounds(reset=false) {
  producerSounds.refresh();
  if (soundSource.soundMode !== "online" || !hosted) return;
  const panel = document.querySelector("studio-online, studio-online-rail");
  if (!panel) return;
  panel.refresh();
  if (reset) $("sounds").scrollTop = 0;
}
function onlineView() {
  const s = onlineState();
  return {
    ...s, source: onlineSource, importing: onlineImporting,
    items: s.items.map(e => {
      const active = onlinePreview?.key === e.source + ":" + e.id;
      const details = [e.category, e.n !== null ? pitch(e.n) : "",
        e.duration !== null ? e.duration.toFixed(e.duration < 10 ? 2 : 1) + " s" : "",
        e.format, e.size !== null ? (e.size / 1048576).toFixed(2) + " MiB" : ""];
      return { ...e, active, loading: active && onlinePreview.loading, details: details.filter(Boolean).join(" · ") };
    }),
  };
}
function cancelOnlinePreview() {
  if(!onlinePreview)return;
  onlinePreview.controller.abort();onlinePreview=null;paintOnlineSounds();
}
async function previewOnlineSound(index) {
  const e=onlineState().items[index], who=onlineSession();if(!e?.available||!who)return;
  stopSound();
  const controller=new AbortController(), ticket=previewTicket, audioContext=context();
  const task={key:`${e.source}:${e.id}`,controller,loading:true};onlinePreview=task;paintOnlineSounds();
  try {
    const data=await localDesk.soundBytes(e.id,controller.signal);
    const b=await audioContext.decodeAudioData(data.buffer);
    if(ticket!==previewTicket||who!==onlineSession()||onlinePreview!==task)return;
    task.loading=false;preview(b);paintOnlineSounds();
    previewNode?.addEventListener("ended",()=>{if(onlinePreview===task){onlinePreview=null;paintOnlineSounds();}},{once:true});
  } catch(err) {
    if(onlinePreview===task){onlinePreview=null;paintOnlineSounds();notify(tr(onlineError(err)));}
  }
}
function onlineMeta(e) {
  if(!e||!Object.hasOwn(onlineSources,e.source)||!/^cc0(?: 1\.0)?$/i.test(e.license))return null;
  const sourceUrl=safeSoundUrl(e.sourceUrl);
  if(!sourceUrl)return null;
  // Store provenance, not the short-lived, session-scoped download token.
  return {source:e.source,sourceUrl,creator:remoteText(e.creator),license:"CC0 1.0",licenseUrl:safeSoundUrl(e.licenseUrl),
    n:Number.isInteger(e.n)&&e.n>=0&&e.n<=127?e.n:null,category:remoteText(e.category),name:remoteText(e.name)};
}
function remoteAsset(e) {
  return Object.values(bank).find(a=>a.online?.source===e.source&&a.online?.sourceUrl===e.sourceUrl);
}
function onlineCredit(e) {
  const m=onlineMeta(e.online);
  return m?[m.source.toUpperCase(),m.creator||tr("Автор не вказаний"),m.license,m.licenseUrl,m.sourceUrl].filter(Boolean).join(" · "):"";
}
async function importOnlineSound(index, keysMode) {
  const e=onlineState().items[index], who=onlineSession();
  if(!e?.available||!who||onlineImporting||!guard())return;
  const project=documentStore.project, target=current(), start=editorNavigation.bar*16, revision=documentStore.revision;
  const valid=()=>who===onlineSession()&&documentStore.project===project&&documentStore.revision===revision&&documentStore.project.tracks.includes(target)&&!target.lock;
  let existing=remoteAsset(e), root=existing?.n??e.n??60, pad;
  if(keysMode&&target.inst==="drum") {
    pad=prompt(tr("Барабан MIDI · 36 бочка, 38 малий, 42 хет"),36);
    if(pad===null)return;
  } else if(keysMode&&e.n===null&&!existing) {
    const entered=prompt(tr("Коренева нота невідома. Вкажіть MIDI 0–127 (60 = C4)."),60);
    if(entered===null)return;
    if(!/^\d{1,3}$/.test(entered)||+entered>127)return notify(tr("Потрібна нота MIDI 0–127."));
    root=+entered;
  }
  if((keysMode?target.inst==="audio":target.inst!=="audio")&&documentStore.project.tracks.length>=80)return notify(tr("Досягнуто 80 доріжок"));
  stopSound();onlineImporting=true;paintOnlineSounds();
  let added;
  try {
    if(!existing) {
      const data=await localDesk.soundBytes(e.id), b=await context().decodeAudioData(data.slice().buffer);
      if(!valid())throw Error(tr("Проєкт або доріжка змінилися. Повторіть додавання."));
      if(!localDesk.fits(project,data.length))
        throw Error(tr("Аудіо не вміщується у сховище. Експортуйте JSON"));
      added=existing=await addAsset(e.name,data,{buffer:b,n:root,tags:e.category,online:onlineMeta(e),valid});
    }
    if(!existing||!valid())throw Error(tr("Проєкт або доріжка змінилися. Повторіть додавання."));
    browserState.drawer=false;
    if(keysMode)assign(existing.id,target,pad);
    else await place(existing.id,start,false,{},target,valid);
    // Keep imported bytes only after a successful explicit placement/assignment.
    if(project===documentStore.project&&projectData(documentStore.project).assets.some(a=>a.id===existing.id))notify(tr("Звук додано до проєкту"));
  } catch(err) {notify(err?.status?tr(onlineError(err)):err.message);}
  finally {
    if(added&&!projectData(project).assets.some(a=>a?.id===added.id)){delete bank[added.id];decoded.delete(added.id);}
    onlineImporting=false;paintOnlineSounds();
  }
}

export { cancelOnlinePreview, importOnlineSound, onlineCredit, onlineMeta, onlinePanel, onlineSource,
  onlineState, onlineView, previewOnlineSound, quickOnlineSearch, searchOnlineSounds,
  selectOnlineSource, setSoundMode };
