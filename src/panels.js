let loopMood = "",
  cat = "",
  query = "",
  filterKey = "",
  filterTempo = "",
  favs = pref("favs", []),
  favOnly = false,
  page = 0;
function library() {
  const head=`<div class="row spread"><h2>${tr("Бібліотека звуків")}</h2>${btn(tr("+ Аудіо або ZIP"),"$('files').click()")}</div>${soundTabs()}`;
  if(soundMode==="online"){
    $("main").innerHTML=`<div class="padded v onlineLibrary">${head}${onlinePanel(false)}</div>`;
    paintOnlineSounds();return;
  }
  $("main").innerHTML =
    `<div class="padded v">${head}<small>${PACK.length} ${tr("файлів VSCO 2 CE · записи та обробки CC0 · джерела в описах звуків")}</small>
 <div class="row"><input type="search" class="grow" style="min-width:min(170px,100%)" placeholder="${tr("Звук або тег…")}" value="${esc(query)}" oninput="query=this.value;results(0)">${choose(Object.fromEntries(["", ...categories, "Власні"].map((c) => [c, tr(c) || tr("Усі категорії")])), cat, "cat=this.value;loopMood='';page=0;library()")}${choose({ "": tr("Нота"), ...Object.fromEntries(keys.map((k) => [k, k])) }, filterKey, "filterKey=this.value;results(0)")}<input type="number" placeholder="BPM" value="${esc(filterTempo)}" oninput="filterTempo=this.value;results(0)">${ib("heart", tr("Улюблені"), "favOnly=!favOnly;library()", favOnly ? "on" : "ghost")}${btn(tr("Скинути"), "loopMood=cat=query=filterTempo=filterKey='';favOnly=false;page=0;library()", "ghost")}</div>
 <div class="row"><small>${tr("Луп-набори")}</small>${[tr("Темний"), tr("Епічний"), tr("Теплий"), tr("Нічне місто")].map((m, i) => btn(m, "selectMood(" + i + ")", "suggestion " + (loopMood === i ? "on" : ""))).join("")}</div>
 <div class="row"><label class="flex">${tr("Доріжка")} ${choose(
   p.tracks.map((t) => t.name),
   sel,
   "sel=+this.value;resetPick();clipIndex=0;masterEdit=false",
   tr("Ціль для звуку"),
  )}</label>${btn(tr("Стоп"), "stopSound()", "ghost")}</div>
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
  $("list").innerHTML =
    '<div class="row"><span class="grow">' +
    a.length +
    ` ${tr("збігів")}</span>` +
    ib("left", tr("Назад"), "results(page-1)", "ghost", page ? "" : "disabled") +
    (page + 1) +
    " / " +
    Math.max(1, Math.ceil(a.length / 24)) +
    ib(
      "right",
      tr("Далі"),
      "results(page+1)",
      "ghost",
      page * 24 + 24 >= a.length ? "disabled" : "",
    ) +
    '</div><div class="grid">' +
    a
      .slice(page * 24, page * 24 + 24)
      .map((e) => {
        let id = "'" + e.id + "'";
        return `<div class="card v"><div class="flex">${ib("play", tr("Слухати"), "hearSound(" + id + ").catch(fail)")}<div class="grow"><b>${esc(tr(e.cat))}</b><br><small>${e.n != null ? pitch(e.n) : tr("Без ноти")} · ${e.bpm ? e.bpm + " BPM" : tr("Один звук")}</small></div>${ib("heart", tr("Улюблені"), "favorite(" + id + ")", favs.includes(e.id) ? "on" : "ghost")}</div><div class="art sample" data-sound="${esc(e.id)}" style="--c:${colors[(e.name.length + e.cat.length) % 7]}"></div><div>${esc(soundName(e))}</div>
 <div class="row bottom">${btn(tr("+ Кліп"), "place(" + id + ").catch(fail)")}${btn(tr("На клавіші"), "assign(" + id + ")", "ghost")}${btn(tr("Деталі"), "info(" + id + ")", "ghost")}</div></div>`;
      })
      .join("") +
    "</div>";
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
    ${editorSession?`<details class="homeDetails"><summary>${tr("У редакторі ·")} ${esc(p.name)}</summary>
    <div class="row">${btn(tr("Зберегти JSON"),"download(p.name+'.json',projectFile(p),'application/json')")}${btn(tr("Знімок"),"snapshot()")}${btn(tr("Перевірити схожість"),"duplicate()")}</div>
    ${history.map((h,i)=>'<div class="row"><span class="grow pre">'+esc(h.label)+'</span>'+btn(tr("Відновити"),"recall("+i+")")+'</div>').reverse().join("")||tr("Історія поки порожня")}
    <details><summary>${tr("Журнал змін")}</summary><div class="pre">${esc(p.log.join("\n"))}</div></details></details>`:""}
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
  modal(
    tr("Експорт"),
    `<div class="row">${btn(tr("Мікс WAV"), "renderFile(-1).catch(fail)", "primary")}${btn(tr("Усі стеми ZIP"), "stems().catch(fail)")}${btn("MIDI", "download(p.name+'.mid',midi(p),'audio/midi')")}${btn(tr("Проєкт JSON"), "download(p.name+'.json',projectFile(p),'application/json')")}</div>
 <div class="row">${btn(tr("Перевірити мікс"), "renderFile(-1,true).catch(fail)")}<label>WAV · 48 kHz · Stereo <select id="wavBits"><option value="16">16-bit PCM</option><option value="24" selected>24-bit PCM</option><option value="32">32-bit Float</option></select></label></div><div id="qc" class="pre"></div>
 <p>${tr("Порожні доріжки ·")} ${esc(
   p.tracks
     .filter((t) => !t.notes.length)
     .map((t) => t.name)
     .join(", ") || tr("немає"),
 )}</p>
 ${p.tracks.map((t, i) => (t.notes.length ? '<div class="row"><span class="grow">' + esc(t.name) + "</span>" + (t.inst !== "audio" ? btn("MIDI", "download(p.tracks[" + i + "].name+'.mid',midi(p," + i + "),'audio/midi')") : "") + btn("WAV", "renderFile(" + i + ").catch(fail)") + "</div>" : "")).join("")}
 <details><summary>${tr("Автори й джерела")}</summary><div class="small pre">${esc(credits(p))}</div></details>${btn(tr("Зберегти список авторів"), "download('Credits.txt',credits(p),'text/plain')")}
 <small>${txt("Експорт WAV по доріжках без окремої стадії мастерингу. Сума може відрізнятися від міксу.","Track WAV files exclude dedicated mastering. Their sum may differ from the mix.")}</small>`,
  );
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
