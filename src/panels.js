let loopMood = "",
  cat = "",
  query = "",
  filterKey = "",
  filterTempo = "",
  favs = pref("favs", []),
  favOnly = false,
  page = 0;
function library() {
  const head = '<studio-library-head style="display:contents"></studio-library-head><studio-sound-tabs style="display:contents"></studio-sound-tabs>';
  if(soundMode==="online"){
    $("main").innerHTML=`<div class="padded v onlineLibrary">${head}${onlinePanel(false)}</div>`;
    return;
  }
  $("main").innerHTML =
    `<div class="padded v">${head}<small>${PACK.length} ${tr("файлів VSCO 2 CE · записи та обробки CC0 · джерела в описах звуків")}</small>
 <studio-sound-filters style="display:contents"></studio-sound-filters>
 <div id="list" class="v"></div></div>`;
  results(page);
}
function selectMood(i) {
  loopMood = loopMood === i ? "" : i;
  cat = query = filterTempo = filterKey = "";
  page = 0;
  favOnly = false;
  library();
}
function inSet(e) {
  if (loopMood === "") return true;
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
        ][loopMood]
      : types.some((c) =>
          [
            ["Дзвони", "Піаніно"],
            ["Скрипка", "Флейта"],
            ["Арфа", "Піаніно"],
            ["Дзвони", "Арфа"],
          ][loopMood].includes(c),
        ))
  );
}
let soundResults;
function results(k) {
  let a = Object.values(bank).filter(
    (e) =>
      inSet(e) &&
      (!cat || cat === e.cat) &&
      (!filterKey || (e.n != null && keys[e.n % 12] === filterKey)) &&
      (!filterTempo || +filterTempo === e.bpm) &&
      (!favOnly || favs.includes(e.id)) &&
      ([e.name, e.cat, english[e.cat], e.tags, e.path].join(" "))
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  page = clamp(k, 0, Math.max(0, Math.ceil(a.length / 24) - 1));
  soundResults = {
    page, total: a.length, pages: Math.max(1, Math.ceil(a.length / 24)),
    items: a.slice(page * 24, page * 24 + 24).map(e => ({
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
  results(page);
}
function info(id) {
  let e = bank[id];
  modal(
    soundName(e),
    '<div class="pre">' +
      esc(credit(e)) +
      "</div>" +
      (e.id.startsWith("u")
        ? `<label>${tr("Теги")} <input id="tag" value="` +
          esc(e.tags) +
          `"></label><label>${tr("Коренева нота MIDI")} <input type="number" id="root" value="` +
          e.n +
          `"></label><label>${tr("BPM одного такту")} <input type="number" id="speed" value="` +
          e.bpm +
          '"></label>' +
          btn(tr("Записати"), "tagAsset('" + id + "')")
        : ""),
  );
}
async function tagAsset(id) {
  let e = bank[id];
  e.tags = $("tag").value;
  e.n = num($("root").value, 0, 127) | 0;
  e.bpm = num($("speed").value, 0, 240);
  await put("audio", e);
  if (hosted) save();
  $("modal").close();
  if($("list"))results(0);else render();
}
function assign(id, target=current(), pad) {
  if(!p.tracks.includes(target)||target.lock) return notify(tr("Спершу зніміть замок доріжки"));
  if(target.inst==="audio"&&p.tracks.length>=80)return notify(tr("Досягнуто 80 доріжок"));
  let n =
    target.inst === "drum"
      ? pad??prompt(tr("Клавіша MIDI · 36 бочка, 38 малий, 42 хет"), 36)
      : "";
  if (n === null) return;
  commit(tr("Семплер · ") + bank[id].name, () => {
    let t=target;
    sel=p.tracks.indexOf(t);
    if(t.inst==="audio"){
      t=track(3,tr("Семплер"),"sample");sel=p.tracks.push(t)-1;
    }
    if (t.inst === "drum") {
      t.map[num(n, 0, 127) | 0] = id;
      t.mix = 1;
    } else {
      t.inst = "sample";
      t.sample = id;
      t.map = {};
    }
    tab = "studio";
    pane = "notes";
    masterEdit=false;clipIndex=0;focused=null;
  });
}
function homeMasthead(){
  return `<header class="homeHeader"><div class="brand"><span class="homeLogo">${icon("logo",28)}</span><strong>Universal <span>Studio</span> <small>0.18 ${hosted?"LOCAL":"OFFLINE"}</small></strong></div>
  <div class="homeTopActions">${languageButton()}${ib("circle-question-mark",tr("Довідка"),"helpPanel()","ghost helpBtn")}</div></header>`;
}
function projectPanel() {
  if (hosted) return localDesk.hub();
  const search=$("projectSearch")?.value??shelfSearch;
  $("main").innerHTML=`<div class="hub projectHome padded v">${homeHero()}
    ${shelf()}
    ${editorSession ? '<studio-project-history style="display:contents"></studio-project-history>' : ""}
    <small>${tr("Дані зберігаються у браузері на цьому пристрої. Для переносу проєкту чи резервної копії використовуйте JSON.")}</small></div>`;
  {$("projectSearch").value=search;filterHome(search);}
}
function snapshot() {
  let name = prompt(tr("Назва знімка"), new Date().toLocaleString(locale()));
  if (name) commit(tr("Знімок · ") + name, () => {});
}
function openProject(i) {
  message = "";
  if(!projects[i])return;
  saveState=offlineFailures.has(projects[i].id)?"Не збережено · експортуйте JSON":"Збережено";
  switchTo(copy(projects[i].x), copy(projects[i].history),false);
}
function freshProject(names=[]){
  const x=blankProject(), base=x.name, taken=new Set(names.map(s=>String(s).toLowerCase()));
  for(let n=2;taken.has(x.name.toLowerCase());n++)x.name=base+" "+n;
  return x;
}
function blank() {
  if(hosted)return localDesk.newProject().catch(fail);
  let x = freshProject(projects.map(row=>row.x.name));
  message = "";
  switchTo(x);
}
function duplicate() {
  if (
    bars(p) < 7 ||
    p.tracks.some((t) => t.lock || (t.inst === "audio" && t.kind < 6))
  ) {
    notify(tr("Для зміни схеми копії потрібні розблоковані доріжки"));
    return;
  }
  let x = distinct(copy(p), savedPrints());
  x.id = uid();
  x.name += tr(" · мутація");
  message = describe(x);
  x.log.push(message);
  switchTo(x);
}
function exportsPanel() {
  studioBridge.notify();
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
  let x = copy(p),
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
  let x = copy(p),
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
    fflate.zipSync(data, { level: 0 }),
    "application/zip",
  );
  el.textContent = tr("Архів зібрано");
}
