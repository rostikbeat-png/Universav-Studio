import { refreshProject } from './workspace.js';
import { decode, preview, silencePreview } from './audio.js';
import { compact, layoutPanels, transportUI } from './desktop.js';
import { current, guard, newTrack } from './editor.js';
import { english } from './english.js';
import { tr } from './i18n.js';
import { commit, place } from './io.js';
import { mastering } from './mastering.js';
import { $, bank, clamp, esc, instruments, kit, soundName } from './music.js';
import { bars, containsBar, pitch, secAt, splitAudioClip, trackRegions, unit } from './offline-core.ts';
import { cancelOnlinePreview, onlinePanel } from './online.js';
import { assign } from './panels.js';
import { resetPick } from './roll.js';
import { browserState, documentStore, editorNavigation, editorSelection, homeState, playbackState,
  pref, remember, soundSource, viewport } from './state.js';
import { fail, notify } from './ui.js';

// View preferences never enter the project or its undo history.
// The song gets the room at the first start. The library opens from the rail, and the browser keeps that choice.
let browserVisible = pref("browser8", false),
  browserWidth = pref("browserWidth8", 218),
  producerWidth = pref("producerWidth8", 336),
  previewTicket = 0;

function toggleBrowser() {
  viewport.mobileOpen = false;
  if (compact()) browserState.drawer = !browserState.drawer;
  else remember("browser8", browserVisible = !browserVisible);
  stopSound();
  refreshProject();
}
function resizeSide(e, left) {
  const handle = e.currentTarget;
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = a => {
    const px=homeState.leftProducer&&!compact()?innerWidth-a.clientX:a.clientX;
    if (left) browserWidth = clamp(px,208,Math.min(390,innerWidth*.22));
    else producerWidth = clamp(innerWidth-px,288,Math.min(480,innerWidth*.29));
    layoutPanels();
    transportUI();
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
    remember(left?"browserWidth8":"producerWidth8",left?browserWidth:producerWidth);
  };
}
function stopSound() {
  if(typeof mastering!=="undefined")mastering.stop();
  previewTicket++;
  silencePreview();
  cancelOnlinePreview();
}
async function hearSound(id) {
  stopSound();
  const ticket = previewTicket, b = await decode(id);
  if (ticket === previewTicket) preview(b);
}
const soundPlace = () => (editorSelection.track + 1) + ' · ' + current().name + ' · ' + tr("Такт ") + (editorNavigation.bar + 1);
// What the list of sounds shows besides its own filter. An edit of notes changes none of it.
function soundStock() {
  const ids = Object.keys(bank);
  return [soundSource.soundMode, ids.length, ids.at(-1)].join("|");
}
function paintBrowser() {
  $("browser").dataset.stock = soundStock();
  $("browser").innerHTML = '<studio-browser-head style="display:contents"></studio-browser-head>' +
    '<studio-sound-tabs style="display:contents"></studio-sound-tabs>' +
    '<small class="destination">' + esc(soundPlace()) + '</small>' +
    (soundSource.soundMode === "online" ? onlinePanel(true) : '<studio-browser-sounds style="display:contents"></studio-browser-sounds>');
}
function browserSounds() {
  const matches = text => text.toLowerCase().includes(browserState.soundFilter.trim().toLowerCase());
  const items = Object.values(bank).filter(e=>(!browserState.soundGroup || browserState.soundGroup===e.cat) &&
    matches([soundName(e),e.name,e.cat,english[e.cat],e.tags,e.path,e.bpm,e.n!=null?pitch(e.n):""].join(" ")));
  const pages = Math.max(1,Math.ceil(items.length/32));
  browserState.soundPage = clamp(browserState.soundPage,0,pages-1);
  const synths = ["synth","fm","drum"].filter(k=>matches(instruments[k]));
  return {
    soundFilter: browserState.soundFilter, soundGroup: browserState.soundGroup, page: browserState.soundPage, pages, total: items.length,
    synths: browserState.soundGroup || browserState.soundPage ? [] : synths.map(key => ({ key, name: instruments[key] })),
    items: items.slice(browserState.soundPage * 32, browserState.soundPage * 32 + 32).map(e => ({
      id: e.id, name: soundName(e),
      meta: [tr(e.cat), e.n != null ? pitch(e.n) : "", e.bpm ? e.bpm + " BPM" : ""].filter(Boolean).join(" · "),
    })),
  };
}
function useInstrument(k) {
  if (!guard()) return;
  browserState.drawer = false;
  if (current().inst==="audio" || (current().inst==="drum")!==(k==="drum"))
    return newTrack(k);
  commit(tr("Інструмент"),()=>{
    current().inst=k;
    if(k==="drum") {current().map=kit(documentStore.project.kit);current().mix=.6;}
    editorNavigation.pane="notes";
  });
}
function insertSound(id, keys) {
  if (!guard()) return;
  browserState.drawer = false;
  stopSound();
  if (keys) assign(id);
  else place(id).catch(fail);
}

// Explicit MIDI boundaries live beside the v2 notes. Unmarked material,
// including legacy projects, groups adjacent occupied bars per section.
const midiRegions = t => trackRegions(t, documentStore.project.sections);
function emptyRegion() {
  if (!guard()) return;
  const t=current(), list=midiRegions(t), z=secAt(documentStore.project,editorNavigation.bar);
  if (t.inst==="audio" || list.some(r=>containsBar(r,editorNavigation.bar))) return;
  const end=Math.min(editorNavigation.bar+4,z.start+z.bars,list.find(r=>r.start>editorNavigation.bar)?.start??Infinity);
  commit(tr("Новий MIDI-кліп"),()=>{
    t.regions=[...list,{start:editorNavigation.bar,bars:end-editorNavigation.bar}];
    resetPick();
    editorNavigation.pane="notes";
    editorNavigation.panelState="both";
  });
}
function regionTools() {
  const t=current(), audio=t.inst==="audio", n=t.notes[editorSelection.clip];
  const r=audio ? n && editorNavigation.bar>=Math.floor(n.s/16) && editorNavigation.bar<(n.s+n.d)/16 :
    midiRegions(t).find(r=>containsBar(r,editorNavigation.bar));
  return { audio, bar: editorNavigation.bar, name:audio && r ? soundName(bank[r.src]) : t.name, exists:!!r, split:!!r && (audio ? n.s < editorNavigation.bar * 16 : editorNavigation.bar > r.start) };
}
function editRegion(action) {
  if (!guard()) return;
  const t=current(), audio=t.inst==="audio", list=audio?[]:midiRegions(t);
  const r=audio?t.notes[editorSelection.clip]:list.find(z=>containsBar(z,editorNavigation.bar));
  if (!r) return;
  const a=audio?r.s:r.start*16, b=audio?a+r.d:a+16*r.bars;
  const inside=n=>audio?n===r:n.s>=a&&n.s<b;
  const other=list.filter(z=>z!==r);
  if(action==="copy" && (2*b-a>bars(documentStore.project)*16 || (audio ?
    t.notes.some(n=>n.s<2*b-a && n.s+n.d>b) :
    other.some(z=>z.start*16<2*b-a && (z.start+z.bars)*16>b) ||
    secAt(documentStore.project,b/16)!==secAt(documentStore.project,(2*b-a)/16-1))))
    return notify(tr("Потрібні вільні такти в межах секції"));
  const cut=editorNavigation.bar*16;
  if(action==="split" && (cut<=a || cut>=b)) return;
  commit(tr("Кліп"),()=>{
    resetPick();
    if(action==="delete") {
      t.notes=t.notes.filter(n=>!inside(n));
      if (!audio) t.regions=other;
      editorSelection.clip=0;
    } else if(action==="copy") {
      t.notes.push(...t.notes.filter(inside).map(n=>({...n,s:n.s+b-a})));
      if(audio) editorSelection.clip=t.notes.length-1;
      else t.regions=[...list,{start:b/16,bars:r.bars}];
      editorNavigation.bar=Math.floor(b/16);
      playbackState.cursor=b;
      viewport.scrollToBar=true;
    } else if(audio) {
      editorSelection.clip=t.notes.push(splitAudioClip(r,cut,unit(documentStore.project)))-1;
    } else {
      t.regions=[...other,{start:r.start,bars:editorNavigation.bar-r.start},{start:editorNavigation.bar,bars:b/16-editorNavigation.bar}];
    }
  });
}

export { browserSounds, browserVisible, browserWidth, editRegion, emptyRegion, hearSound, insertSound,
  midiRegions, paintBrowser, previewTicket, producerWidth, regionTools, resizeSide, soundPlace,
  soundStock, stopSound, toggleBrowser, useInstrument };
