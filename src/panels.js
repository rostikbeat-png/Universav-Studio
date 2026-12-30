import { refreshProject } from './workspace.js';
import { archiveCodec } from './archive.js';
import { localDesk } from './account.js';
import { bounce, stop } from './audio.js';
import { waveCards } from './desktop.js';
import { current } from './editor.js';
import { english } from './english.js';
import { locale, tr } from './i18n.js';
import { commit, download, offlineFailures, projectRows, put, save, storageText, switchTo,
  syncOffline } from './io.js';
import { $, PACK, bank, blankProject, clamp, colors, copy, credits, distinct, num, soundName, track,
  uid } from './music.js';
import { analyzeMix, audioWav, bars, keys, pitch } from './offline-core.ts';
import { onlinePanel } from './online.js';
import { describe, savedPrints } from './producer.js';
import { filterHome, homeHero, shelf, shelfSearch } from './session.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, hosted, libraryFilters,
  pref, remember, sessionState, soundSource } from './state.js';
import { fail, modal, notify } from './ui.js';
import { notifyViews } from './view-store.js';

let favs = pref("favs", []);
function library() {
  const head = '<studio-library-head style="display:contents"></studio-library-head><studio-sound-tabs style="display:contents"></studio-sound-tabs>';
  if(soundSource.soundMode==="online"){
    $("main").innerHTML=`<div class="padded v onlineLibrary">${head}${onlinePanel(false)}</div>`;
    return;
  }
  $("main").innerHTML =
    `<div class="padded v">${head}<small>${PACK.length} ${tr("файлів VSCO 2 CE · записи та обробки CC0 · джерела в описах звуків")}</small>
 <studio-sound-filters style="display:contents"></studio-sound-filters>
 <div id="list" class="v"></div></div>`;
  results(libraryFilters.page);
}
function selectMood(i) {
  libraryFilters.loopMood = libraryFilters.loopMood === i ? "" : i;
  libraryFilters.cat = libraryFilters.query = libraryFilters.filterTempo = libraryFilters.filterKey = "";
  libraryFilters.page = 0;
  libraryFilters.favOnly = false;
  library();
}
function inSet(e) {
  if (libraryFilters.loopMood === "") return true;
  if (!e.parts) return false;
  const types = e.parts.map((id) => bank[id].cat);
  return (
    e.cat === "Перехід" ||
    (e.cat === "Ритм-луп"
      ? [
          e.bpm < 100 || e.bpm >= 135,
          e.bpm > 120,
          e.bpm <= 105,
          e.bpm >= 95 && e.bpm <= 145,
        ][libraryFilters.loopMood]
      : types.some((c) =>
          [
            ["Дзвони", "Піаніно"],
            ["Скрипка", "Флейта"],
            ["Арфа", "Піаніно"],
            ["Дзвони", "Арфа"],
          ][libraryFilters.loopMood].includes(c),
        ))
  );
}
let soundResults;
function results(k) {
  let a = Object.values(bank).filter(
    (e) =>
      inSet(e) &&
      (!libraryFilters.cat || libraryFilters.cat === e.cat) &&
      (!libraryFilters.filterKey || (e.n != null && keys[e.n % 12] === libraryFilters.filterKey)) &&
      (!libraryFilters.filterTempo || +libraryFilters.filterTempo === e.bpm) &&
      (!libraryFilters.favOnly || favs.includes(e.id)) &&
      ([e.name, e.cat, english[e.cat], e.tags, e.path].join(" "))
        .toLowerCase()
        .includes(libraryFilters.query.toLowerCase()),
  );
  libraryFilters.page = clamp(k, 0, Math.max(0, Math.ceil(a.length / 24) - 1));
  soundResults = {
    page: libraryFilters.page, total: a.length, pages: Math.max(1, Math.ceil(a.length / 24)),
    items: a.slice(libraryFilters.page * 24, libraryFilters.page * 24 + 24).map(e => ({
      id: e.id, name: soundName(e), category: tr(e.cat),
      note: e.n != null ? pitch(e.n) : tr("Без ноти"),
      tempo: e.bpm ? e.bpm + " BPM" : tr("Один звук"),
      color: colors[(e.name.length + e.cat.length) % 7],
      favorite: favs.includes(e.id),
    })),
  };
  $("list").innerHTML = '<studio-sound-results style="display:contents"></studio-sound-results>';
  waveCards();
}
function favorite(id) {
  favs = favs.includes(id) ? favs.filter((i) => i !== id) : [...favs, id];
  remember("favs", favs);
  results(libraryFilters.page);
}
let dialogSound = "";
function info(id) {
  dialogSound = id;
  modal(soundName(bank[id]), '<studio-sound-details style="display:contents"></studio-sound-details>');
}
async function tagAsset(id, tags, root, speed) {
  let e = bank[id];
  e.tags = tags;
  e.n = num(root, 0, 127) | 0;
  e.bpm = num(speed, 0, 240);
  await put("audio", e);
  if (hosted) save();
  $("modal").close();
  if($("list"))results(0);else refreshProject();
}
function assign(id, target=current(), pad) {
  if(!documentStore.project.tracks.includes(target)||target.lock) return notify(tr("Спершу зніміть замок доріжки"));
  if(target.inst==="audio"&&documentStore.project.tracks.length>=80)return notify(tr("Досягнуто 80 доріжок"));
  let n =
    target.inst === "drum"
      ? pad??prompt(tr("Клавіша MIDI · 36 бочка, 38 малий, 42 хет"), 36)
      : "";
  if (n === null) return;
  commit(tr("Семплер · ") + bank[id].name, () => {
    let t=target;
    editorSelection.track=documentStore.project.tracks.indexOf(t);
    if(t.inst==="audio"){
      t=track(3,tr("Семплер"),"sample");editorSelection.track=documentStore.project.tracks.push(t)-1;
    }
    if (t.inst === "drum") {
      t.map[num(n, 0, 127) | 0] = id;
      t.mix = 1;
    } else {
      t.inst = "sample";
      t.sample = id;
      t.map = {};
    }
    editorNavigation.tab = "studio";
    editorNavigation.pane = "notes";
    editorSettings.masterEdit=false;editorSelection.clip=0;editorSelection.note=null;
  });
}
function homeMasthead() {
  return '<header class="homeHeader"><studio-header style="display:contents"></studio-header></header>';
}
function projectPanel() {
  if (hosted) return localDesk.hub();
  const search=$("projectSearch")?.value??shelfSearch;
  $("main").innerHTML=`<div class="hub projectHome padded v">${homeHero()}
    ${shelf()}
    ${documentStore.active ? '<studio-project-history style="display:contents"></studio-project-history>' : ""}
    <small>${tr("Дані зберігаються у браузері на цьому пристрої. Для переносу проєкту чи резервної копії використовуйте JSON.")}</small>
    <small id="storageNote">${storageText()}</small></div>`;
  {$("projectSearch").value=search;filterHome(search);}
}
function snapshot() {
  let name = prompt(tr("Назва знімка"), new Date().toLocaleString(locale()));
  if (name) commit(tr("Знімок · ") + name, () => {});
}
function openProject(i) {
  sessionState.message = "";
  if(!sessionState.projects[i])return;
  sessionState.saveState=offlineFailures.has(sessionState.projects[i].id)?"Не збережено · експортуйте JSON":"Збережено";
  projectRows.opened(sessionState.projects[i]);
  switchTo(copy(sessionState.projects[i].x), copy(sessionState.projects[i].history),false);
  // The list can be older than the database.
  syncOffline().catch(fail);
}
function freshProject(names=[]){
  const x=blankProject(), base=x.name, taken=new Set(names.map(s=>String(s).toLowerCase()));
  for(let n=2;taken.has(x.name.toLowerCase());n++)x.name=base+" "+n;
  return x;
}
function blank() {
  if(hosted)return localDesk.newProject().catch(fail);
  let x = freshProject(sessionState.projects.map(row=>row.x.name));
  sessionState.message = "";
  switchTo(x);
}
function duplicate() {
  if (
    bars(documentStore.project) < 7 ||
    documentStore.project.tracks.some((t) => t.lock || (t.inst === "audio" && t.kind < 6))
  ) {
    notify(tr("Для зміни схеми копії потрібні розблоковані доріжки"));
    return;
  }
  let x = distinct(copy(documentStore.project), savedPrints());
  x.id = uid();
  x.name += tr(" · мутація");
  sessionState.message = describe(x);
  x.log.push(sessionState.message);
  switchTo(x);
}
function exportsPanel() {
  notifyViews();
  modal(tr("Експорт"), "<studio-export-dialog style='display:contents'></studio-export-dialog>");
}
function qcText(b) {
  let a = analyzeMix(b);
  return (
    tr("Пік ") +
    a.peak.toFixed(2) +
    " dBFS · " +
    a.lufs.toFixed(1) +
    " LUFS-I · " +
    (a.clip ? tr("Кліпінг, відліків ") + a.clip : tr("Без кліпінгу")) +
    " · " +
    b.duration.toFixed(2) +
    tr(" с")
  );
}
function exportBits(){return [16,24,32].includes(Number($("wavBits")?.value))?Number($("wavBits").value):16;}
async function renderFile(i, test = false) {
  stop();
  let x = copy(documentStore.project),
    bits = exportBits(), el = $("qc");
  el.textContent = tr("Рендер…");
  let b = await bounce(x, i);
  el.textContent = qcText(b);
  if (!test)
    download(
      (i < 0 ? x.name : x.tracks[i].name) + ".wav",
      audioWav(b,bits),
      "audio/wav",
    );
}
async function stems() {
  let x = copy(documentStore.project),
    bits = exportBits(), data = {},
    el = $("qc");
  stop();
  for (let [i, t] of x.tracks.entries()) {
    if (!t.notes.length) continue;
    el.textContent = tr("Рендер · ") + t.name;
    let b = await bounce(x, i);
    data[i + 1 + "-" + t.name.replace(/[^\p{L}\p{N} _-]/gu, "") + ".wav"] =
      new Uint8Array(audioWav(b,bits));
  }
  data["Credits.txt"] = new TextEncoder().encode(credits(x));
  download(
    x.name + "-Stems.zip",
    archiveCodec.zipSync(data, { level: 0 }),
    "application/zip",
  );
  el.textContent = tr("Архів зібрано");
}

export { assign, blank, dialogSound, duplicate, exportsPanel, favorite, freshProject, homeMasthead,
  info, library, openProject, projectPanel, renderFile, results, selectMood, snapshot, soundResults,
  stems, tagAsset };
