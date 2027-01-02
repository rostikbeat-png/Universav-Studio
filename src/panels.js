import { refreshProject } from './workspace.js';
import { localDesk } from './account.js';
import { waveCards } from './desktop.js';
import { current } from './editor.js';
import { english } from './english.js';
import { homeMasthead, openListed, projectPanel } from './home.js';
import { locale, tr } from './i18n.js';
import { commit, put, save, switchTo } from './io.js';
import { $, PACK, bank, clamp, colors, copy, distinct, num, soundName, track, uid } from './music.js';
import { bars, keys, pitch } from './offline-core.ts';
import { onlinePanel } from './online.js';
import { describe, savedPrints } from './producer.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, hosted, libraryFilters,
  pref, remember, sessionState, soundSource } from './state.js';
import { modal, notify } from './ui.js';
import { notifyViews } from './view-store.js';

// The sounds with a heart. On a server every person has an own list.
let hearts = { place: null, ids: [] };
function favourites() {
  const place = hosted ? "favs." + localDesk.profile()?.id : "favs";
  if (hearts.place !== place) {
    const ids = pref(place, []);
    hearts = { place, ids: Array.isArray(ids) ? ids : [] };
  }
  return hearts.ids;
}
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
  const favs = favourites();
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
  const ids = favourites();
  hearts.ids = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
  remember(hearts.place, hearts.ids);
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
// The producer opens a project by its place in the list.
function openProject(index) { openListed(sessionState.projects[index]?.id); }
function snapshot() {
  let name = prompt(tr("Назва знімка"), new Date().toLocaleString(locale()));
  if (name) commit(tr("Знімок · ") + name, () => {});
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
  x.log.push(describe(x));
  switchTo(x);
}
function exportsPanel() {
  notifyViews();
  modal(tr("Експорт"), "<studio-export-dialog style='display:contents'></studio-export-dialog>");
}

export { assign, dialogSound, duplicate, exportsPanel, favorite, homeMasthead, info, library, openProject, projectPanel, results,
  selectMood, snapshot, soundResults, tagAsset };
