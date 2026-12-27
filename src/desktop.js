let panelState = "both",
  split = pref("split8", 0.61),
  loopMode = "project",
  autoFollow = true,
  peakHold = 0,
  modeButton = false,
  previousRollHeight = 0,
  compact = () => innerWidth <= 1050,
  smallScreen = () => innerWidth < 740;
const markers = {
  i: "#ad9ce1",
  v: "#94a2bf",
  h: "#bf9bfa",
  d: "#ff9765",
  b: "#72ceb9",
  f: "#92a4bc",
};
const two = (n) => String(Math.floor(n)).padStart(2, "0");
function timerLabel(sec, ms = false) {
  return (
    two(sec / 60) + ":" + two(sec % 60) + (ms ? "." + two((sec % 1) * 100) : "")
  );
}
const projectSecs = (x) => bars(x) * 16 * unit(x);
const tool = (i, k, txt, cls = "ghost", attrs = "") =>
  btn(icon(i, 16) + "<span>" + txt + "</span>", k, cls, attrs);
function updateUndo() {
  if ($("undo")) $("undo").disabled = !history.length;
  if ($("redo")) $("redo").disabled = !future.length;
}
function rename() {
  modal(
    tr("Назва проєкту"),
    '<input id="pname" maxlength="140" value="' +
      esc(p.name) +
      '" onkeydown="if(event.key===\'Enter\')acceptName()">' +
      btn(tr("Зберегти"), "acceptName()", "primary"),
  );
  $("pname").select();
}
function acceptName() {
  let title = $("pname").value.trim();
  if (!title) return;
  $("modal").close();
  commit(tr("Назва проєкту"), () => (p.name = title));
}
function helpPanel() {
  modal(
    tr("Робота у студії"),
    `<div class="v tips">
 <b>${tr("Таймлайн")}</b><p>${tr("Виберіть кліп або номер такту. Мишею можна пересунути цілу секцію партії по доріжці. З Ctrl створюється копія. Щоб зациклити секцію, виберіть «Секція» на панелі аранжування. Потягніть розділювач між доріжками й редактором, щоб змінити їх висоту.")}</p>
 <b>${tr("Піано-рол")}</b><p>${tr("Клацніть порожнє місце для нової ноти. Перетягуйте ноту або її правий край. Shift дозволяє вибрати кілька нот. Тягніть стовпчик унизу для зміни сили. На телефоні торкніться ноти й натисніть її назву біля олівця для точного редагування.")}</p>
 <b>${tr("Доріжки")}</b><p>${tr("M вимикає доріжку, S залишає її соло. Замок забороняє редагування. Подвійний клік по назві відкриває параметри доріжки. На сенсорному екрані натисніть три крапки вгорі редактора.")}</p>
 <div class="shortcuts">${[
   [tr("Пробіл"), tr("Грати / пауза")],
   ["L", tr("Цикл")],
   ["C", txt("Розрізати кліп за тактом","Cut clips on a bar")],
   ["Shift M", txt("Вимкнути або увімкнути кліп","Toggle clip mute")],
   ["M", tr("Метроном")],
   ["Ctrl Z / Ctrl Shift Z", tr("Скасувати / повторити")],
   ["Ctrl S", tr("Зберегти JSON на диск")],
   ["Delete", tr("Видалити вибрані ноти")],
   ["Ctrl D", tr("Подвоїти ноти")],
   ["← → ↑ ↓", tr("Час та висота вибраних нот")],
   ["Esc", tr("Вийти з великої панелі")],
 ]
   .map(([key, l]) => "<span>" + l + "</span><kbd>" + key + "</kbd>")
   .join("")}</div>
 <p class="mutedText">${txt("Версія 0.18 ·","Version 0.18 ·")} ${hosted ? tr("Локальний сервер · SQLite") : tr("Автономно · сховище браузера")}${tr(". Для перенесення на інший пристрій експортуйте JSON.")}</p></div>`,
  );
}
function masthead() {
  const tabs = {
    studio: ["studio", tr("Студія")],
    library: ["lib", tr("Звуки")],
    reference: ["activity", tr("Аналіз")],
    projects: ["folder", tr("Головна")],
  };
  return `<header>
 <div class="brand"><svg width="37" height="37" viewBox="0 0 40 40" fill="none" stroke="#78e6d3" stroke-linecap="round" stroke-width="4"><path d="M5 10v12a15 15 0 0 0 30 0V10M13 16v6a7 7 0 0 0 14 0V9M20 4v16"/></svg><strong>Universal <span>Studio</span> <small>${hosted?"LOCAL":"OFFLINE"}</small></strong></div>
 <nav>${Object.entries(tabs)
   .map(([k, [i, txt]]) =>
     tool(
       i,
       "navTo('" + k + "')",
       txt,
       tab === k ? "active" : "",
       'data-nav="' + k + '"',
     ),
   )
   .join("")}</nav>
 <div class="flex headActions">${languageButton()}${ib("circle-question-mark", tr("Довідка"), "helpPanel()", "ghost helpBtn")}${tool("upload", "$('files').click()", tr("Імпорт"), "ghost importBtn", `aria-label="${tr("Імпорт")}"`)}${ib("layers",txt("Імпорт стемів","Import stems"),"openStems()","ghost importBtn")}${tool("export", "exportsPanel()", tr("Експорт"), "primary", `aria-label="${tr("Експорт")}"`)}${ib("spark", tr("Продюсер"), "producerToggle()", "miniProducer ghost on")}</div>
 </header>`;
}
function transport() {
  const isRec = rec?.state === "recording";
  return `<div class="transport">
 <div class="identity"><div class="grow"><button class="projectTitle" onclick="rename()" title="${tr("Змінити назву")}">${esc(p.name)}${icon("pen", 13)}</button><div class="saveStatus"><span class="dot"></span><span id="save">${esc(tr(saveState))}</span></div></div>
 <div class="flex undo">${ib("undo", tr("Скасувати"), "recall()", "ghost", 'id="undo"')}${ib("redo", tr("Повторити"), "recall(0,true)", "ghost", 'id="redo"')}</div></div>
 <div class="transportCore">
 <div class="buttons">${ib("back", tr("На початок"), "goBar(0)")}${ib("play", tr("Грати / пауза · Пробіл"), "togglePlay()", "play", 'id="play"')}${ib("stop", tr("Стоп"), "if(rec?.state==='recording')record();stop()")}${ib("rec", tr("Записати дубль / завершити"), "record().catch(fail)", "record ghost " + (isRec ? "on" : ""))}${ib("loop", tr("Цикл · L"), "toggleLoop()", "ghost", 'id="loop"')}${ib("metro", tr("Метроном · M"), "metro=!metro;transportUI()", "ghost", 'id="metro"')}</div>
 <div class="readout"><div class="chron"><time id="position">01.01.01</time><small class="mono" id="elapsed"></small></div>
 <label class="tempo"><input id="bpm" type="number" min="40" max="240" value="${+p.bpm.toFixed(2)}" onchange="tempo(this.value)" aria-label="${tr("Темп")}"><small>BPM</small></label>
 <div class="tonal">${choose(toneOptions(), p.key + "-" + p.mode, "let [k,m]=this.value.split('-');commit(tr('Транспозиція'),()=>transpose(p,+k,m))", tr("Тональність"))}<small>4/4</small></div></div>
 </div>
 <div class="flex masterBlock"><button id="masterBtn" title="${tr("Відкрити мікшер")}" onclick="showMixer()"><div class="flex spread"><small>${tr("Майстер")}</small><span id="peak">−∞ dB</span></div><div class="masterMeter"><i id="level"></i></div><div class="masterMeter"><i id="levelR"></i></div></button>
 ${tool("spark", "producerToggle()", tr("Продюсер"), "producerToggle " + ((side && !compact()) || mobileOpen ? "on" : ""), `aria-label="${tr("Панель продюсера")}"`)}</div>
 </div>`;
}
function render() {
  if (!["studio","library","projects","reference"].includes(tab)) tab="studio";
  if(tab==="projects" || !editorSession){
    tab="projects";
    $("app").innerHTML=homeMasthead()+'<main class="homePage page" id="main"></main>';
    projectPanel();
    return;
  }
  const browserScroll=$("sounds")?.scrollTop||0;
  let lastroll = $("roll")?.dataset.fingerprint,
    scr = $("arr"),
    sx = scr?.scrollLeft || 0,
    sy = scr?.scrollTop || 0,
    oldNoteH = noteH,
    rollTop = $("roll")?.scrollTop,
    rollLeft = $("roll")?.scrollLeft || 0,
    oldMix = $("mix") ? $("body").scrollLeft : 0,
    oldAside = $("talk")?.scrollTop || 0;
  let modalSide = mobileOpen && compact(), studio=tab==="studio";
  const left=studio && (compact()?drawer:browserVisible);
  $("app").innerHTML =
    masthead() +
    transport() +
    `<div class="workspace ${leftProducer?"flip":""} ${side && studio ? "" : "hidden"}">
      ${left?`<div id="browser"></div><div class="grip leftGrip" onpointerdown="resizeSide(event,true)"></div>`:""}
      <main class="${studio ? "desk" : "page"}" id="main"></main>
      ${modalSide || (compact() && left) ? `<button class="shade" onclick="${modalSide?'producerToggle()':'toggleBrowser()'}" aria-label="${tr("Закрити панель")}"></button>` : ""}
      ${studio&&side?`<div class="grip" onpointerdown="resizeSide(event,false)"></div>`:""}
      <aside id="aside" class="${modalSide ? "open" : ""}"></aside></div>`;
  updateUndo();
  if (tab === "studio") {
    if(left) {paintBrowser();$("sounds").scrollTop=browserScroll;}
    arrange();
    editor();
    layoutPanels();
    $("arr").scrollLeft = sx;
    $("arr").scrollTop = sy;
    if (scrollToBar) {
      revealBar();
      scrollToBar = false;
    }
    if ($("roll")) {
      let prev = $("roll").dataset;
      if (lastroll === prev.fingerprint) {
        // Keep the pitch at the center when viewport or note-row height changes.
        const h = $("roll").clientHeight;
        $("roll").scrollTop = previousRollHeight && h && rollTop != null
          ? (rollTop + (previousRollHeight - 24) / 2) * noteH / oldNoteH - (h - 24) / 2
          : autoScroll();
        $("roll").scrollLeft = rollLeft;
      } else {
        $("roll").scrollTop = autoScroll();
        $("roll").scrollLeft =
          ((bar - rollA / 16) / (rollB - rollA)) * 16 * $("field").clientWidth;
      }
    }
    previousRollHeight = $("roll")?.clientHeight || 0;
    if ($("mix")) $("body").scrollLeft = oldMix;
  } else if (tab === "library") library();
  else if (tab === "projects") projectPanel();
  else referencePanel();
  drawProducer();
  if ($("talk")) $("talk").scrollTop = oldAside;
  transportUI();
  let active = document.querySelector("nav .active");
  if (active) active.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function layoutPanels() {
  let m = $("main");
  if (!m?.classList.contains("desk")) return;
  m.dataset.mode = panelState;
  m.style.setProperty("--split", split * 100 + "%");
  m.parentNode.style.setProperty("--leftWidth",browserWidth+"px");
  m.parentNode.style.setProperty("--rightWidth",producerWidth+"px");
  m.style.setProperty("--label",smallScreen()?"136px":m.clientWidth<760?"190px":"215px");
  m.style.setProperty("--lane",smallScreen()?"65px":innerHeight>900?"96px":"84px");
}
function setPanel(v) {
  panelState = panelState === v ? "both" : v;
  render();
}
function splitter(e) {
  if (panelState !== "both") return;
  e.preventDefault();
  let handle = e.currentTarget,
    box = $("main").getBoundingClientRect();
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (a) => {
    split = clamp((a.clientY - box.top) / box.height, 0.25, 0.74);
    layoutPanels();
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
    remember("split8", split);
  };
}
window.addEventListener("resize", () => {
  if (!p) return;
  if (!compact()) mobileOpen = drawer = false;
  if ($("main")?.classList.contains("desk") && !!$("browser")!==(compact()?drawer:browserVisible)) return render();
  layoutPanels();
  if ($("roll")) render();
  transportUI();
});
function fitTimeline() {
  const w=$("arr").clientWidth-$("label0").offsetWidth;
  zoom=clamp(w/(bars(p)*76),.005,1);
  $("arr").scrollLeft = 0;
  render();
}
function zoomTime(f) {
  zoom = clamp(zoom * f, 0.05, 6);
  scrollToBar = true;
  render();
}
function buttonState(k, on) {
  if ($(k)) $(k).classList.toggle("on", on);
}
const dbText = (n) =>
  n > 1e-5 ? (20 * Math.log10(n)).toFixed(1) + " dB" : "−∞ dB";
function transportUI(pk = 0, right = pk) {
  if (!$("play")) return;
  if ($("play").dataset.run !== String(playing)) {
    $("play").dataset.run = playing;
    $("play").innerHTML = icon(playing ? "pause" : "play", 19);
  }
  buttonState("loop", loop);
  buttonState("metro", metro);
  let active = live?.x || p,
    step = Math.floor(cursor);
  $("position").textContent = [
    Math.floor(step / 16) + 1,
    (Math.floor(step / 4) % 4) + 1,
    (step % 4) + 1,
  ]
    .map(two)
    .join(".");
  $("elapsed").textContent = timerLabel(cursor * unit(active), true);
  showMaster(pk, right);
  if ($("playline")) {
    let ratio = cursor / (16 * bars(active)),
      a = $("arr"),
      x = ratio * $("ribbon").offsetWidth;
    $("playline").style.left = $("label0").offsetWidth + x + "px";
    if (
      playing &&
      autoFollow &&
      a.clientWidth > 0 &&
      (x > a.scrollLeft + a.clientWidth - $("label0").offsetWidth - 10 ||
        x < a.scrollLeft - 4)
    )
      a.scrollLeft = Math.max(0, x - 45);
  }
  if ($("needle")) {
    let pos = (cursor - rollA) / (rollB - rollA);
    $("needle").hidden = pos < 0 || pos >= 1;
    $("needle").style.left = 100 * pos + "%";
  }
  if ($("drumgrid") && $("drumgrid").dataset.step !== String(step)) {
    $("drumgrid").dataset.step = step;
    document
      .querySelectorAll(".pad.now")
      .forEach((el) => el.classList.remove("now"));
    if (playing && Math.floor(step / 16) === bar)
      document
        .querySelectorAll(".st" + (step % 16))
        .forEach((el) => el.classList.add("now"));
  }
}
function setCycle(mode) {
  loopMode = mode;
  loop = true;
  if (playing) resumeRange();
  render();
}
function toggleLoop() {
  loop = !loop;
  if (playing && live?.x === p) resumeRange();
  transportUI();
}
function cycleRange() {
  if(loop && loopMode==='range' && customCycle){
    const end=Math.min(bars(p),customCycle[1]);
    return [16*Math.min(customCycle[0]-1,end-1),16*end];
  }
  if (!loop || loopMode === "project") return [0, bars(p) * 16];
  let z = secAt(p, bar);
  return loopMode === "section"
    ? [z.start * 16, (z.start + z.bars) * 16]
    : [bar * 16, (bar + 1) * 16];
}
function resumeRange() {
  let [a, b] = cycleRange();
  play(p, cursor < a || cursor >= b ? a : cursor, b, a).catch(fail);
}
function trackOptions(i = sel) {
  let t = p.tracks[i];
  modal(
    t.name,
    `<label class="v">${tr("Назва доріжки")}<input id="laneName" value="${esc(t.name)}" maxlength="56"></label>
 <div class="row">${btn(tr("Зберегти назву"), "setTrackName(" + i + ")", "primary")}${btn(tr("Зробити копію"), "cloneTrack(" + i + ")")}${btn(t.lock ? tr("Розблокувати") : tr("Заблокувати"), "$('modal').close();flip(" + i + ",'lock')")}</div>
 <div class="row">${btn("VST3", "vstPanel("+i+")")}${btn(tr("Очистити"), "clearLane(" + i + ",false)", "danger")}${i >= 7 ? btn(tr("Видалити доріжку"), "clearLane(" + i + ",true)", "danger") : ""}</div>`,
  );
}
function setTrackName(i) {
  let n = $("laneName").value.trim();
  if (!n || p.tracks[i].lock) {
    $("err").textContent = tr("Вкажіть назву та розблокуйте доріжку.");
    return;
  }
  $("modal").close();
  commit(tr("Назва"), () => (p.tracks[i].name = n));
}
function cloneTrack(i) {
  $("modal").close();
  if (p.tracks.length >= 80) return notify(tr("Досягнуто 80 доріжок"));
  commit(tr("Копія доріжки"), () => {
    let t = copy(p.tracks[i]);
    t.name += " · 2";
    t.lock = false;
    t.mute = true;
    t.solo = false;
    resetPick();
    sel = p.tracks.push(t) - 1;
    pane = t.inst === "audio" ? "audio" : "notes";
    clipIndex = 0;
  });
  $("arr").scrollTop = $("arr").scrollHeight;
}
function clearLane(i, remove) {
  let t = p.tracks[i];
  if (t.lock) {
    $("err").textContent = tr("Спершу розблокуйте доріжку");
    return;
  }
  if (!confirm((remove ? tr("Видалити ") : tr("Очистити ")) + t.name + "?")) return;
  $("modal").close();
  commit(t.name, () => {
    if (remove) p.tracks.splice(i, 1);
    else {t.notes = []; delete t.regions;}
    sel = clamp(sel, 0, p.tracks.length - 1);
    resetPick();
    clipIndex = 0;
  });
}
function arrange() {
  let len = bars(p),
    pos = (a, d) =>
      "left:" +
      (a / len) * 100 +
      "%;width:calc(" +
      (d / len) * 100 +
      "% - 1px)";
  let row = (t, i) => {
    let audio = t.inst === "audio",
      sectionContent = audio
        ? t.notes
            .map(
              (n, j) =>
                '<button class="region ' +
                (sel===i && clipIndex===j ? "sel " : "") + (!audible(p, t) ? "off" : "") +
                '" style="' +
                pos(n.s / 16, n.d / 16) +
                '" onclick="focusTrack(' +
                i +
                "," +
                `Math.floor((${n.s}+${n.d}*Math.max(0,Math.min(.9999,event.detail?event.offsetX/this.clientWidth:0)))/16)` +
                "," +
                j +
                ')" data-wave="' +
                esc(n.src) +
                '">' +
                esc(soundName(bank[n.src])) +
                "</button>",
            )
            .join("")
        : midiRegions(t)
            .map((z, j) => {
              let a = z.start * 16,
                b = a + z.bars * 16,
                notes = t.notes.filter((n) => n.s >= a && n.s < b);
              return btn(
                `<span>${esc(t.name)} · ${z.start+1}–${z.start+z.bars}</span>`+(notes.length?spark(notes, a, b, t.inst === "drum"):""),
                "focusTrack(" +
                  i +
                  "," +
                  z.start +
                  "+Math.min(" +
                  (z.bars - 1) +
                  ",Math.floor((event.detail===0?0:event.offsetX)/this.clientWidth*" +
                  z.bars +
                  ")))",
                "region " +
                  (i === sel && containsBar(z,bar) ? "sel " : "") +
                  (!audible(p, t) ? "off" : ""),
                'style="' +
                  pos(z.start, z.bars) +
                  '" title="' +
                  esc(t.name) +
                  " · " +
                  (z.start+1)+"–"+(z.start+z.bars) +
                  " · " +
                  notes.length +
                  tr(" нот") + '"',
              );
            })
            .join("");
    let instrument =
      t.inst === "sample"
        ? tr(bank[t.sample]?.cat)
        : t.inst === "drum"
          ? i === 0
            ? Object.keys(t.map).length ? kitNames[p.kit] : instruments.drum
            : tr("Перкусія")
          : instruments[t.inst];
    return `<div class="trackRow" style="--c:${colors[t.kind]}"><div class="label ${i === sel ? "sel" : ""}" oncontextmenu="event.preventDefault();trackOptions(${i})">
 <button class="trackPick" onclick="focusTrack(${i})" ondblclick="trackOptions(${i})" title="${esc(t.name)}"><span class="badge">${icon(icons[t.kind], 18)}</span><span class="laneTitle">${esc(t.name)}<small>${esc(instrument || instruments[t.inst])}</small></span></button>
  ${fxRail(t,i)}<div class="laneActions">${controls(t, i)}${btn("FX",`sel=${i};resetPick();masterEdit=false;pane='fx';panelState='both';render()`,"tiny",`title="${tr("Ефекти")}"`)}
  <input id="vol${i}" type="range" min="0" max="1.35" step=".01" value="${t.vol}" title="${tr("Гучність")} · ${dbText(t.vol)}" aria-label="${tr("Гучність ·")} ${esc(t.name)}" oninput="this.title=tr('Гучність')+' · '+dbText(+this.value)" onchange="adjust(${i},'vol',+this.value);if($('mix'))mixPanel()">
  <input id="pan${i}" class="panInline" type="range" min="-1" max="1" step=".01" value="${t.pan}" title="${tr("Панорама")} · ${Math.round(t.pan*100)}%" aria-label="${tr("Панорама ·")} ${esc(t.name)}" oninput="this.title=tr('Панорама')+' · '+Math.round(+this.value*100)+'%'" onchange="adjust(${i},'pan',+this.value);if($('mix'))mixPanel()" ondblclick="adjust(${i},'pan',0);this.value=0;if($('mix'))mixPanel()"></div><div class="tinyLevel"><i id="meter${i}"></i></div>${audio?ib("rec",tr("Запис на цю доріжку"),`armedTrack=armedTrack===p.tracks[${i}]?null:p.tracks[${i}];render()`,"armTrack tiny "+(t===armedTrack?"on":""),t.lock||rec?.state==="recording"?"disabled":""):""}</div>
 <div class="strip ${i === sel ? "selected" : ""}" onclick="if(event.target===this)focusTrack(${i},Math.floor((event.detail===0?0:event.offsetX)/this.clientWidth*${len}))">${sectionContent}${audio && !t.notes.length ? tool("mic", "focusTrack(" + i + ");record().catch(fail)", tr("Записати дубль"), "arm ghost") : ""}</div></div>`;
  };
  $("main").innerHTML = `<section class="upper">
  <div class="racktop">${ib("lib",tr("Звуки"),"toggleBrowser()",$("browser")?"on":"ghost",'id="browserToggle"')}<div class="rail"><b>${tr("Аранжування")}</b><small class="detailsCount">${len} ${tr("такт. ·")} ${timerLabel(projectSecs(p))}</small><div class="sep"></div>${arrangementTools()}${clipControls()}
 ${tool("layers", "editSections()", tr("Секції"))}${tool("scissors", "clipTools()", tr("Фрагмент"))}${ib("crosshair", tr("Слідкувати за курсором"), "autoFollow=!autoFollow;this.classList.toggle('on',autoFollow)", autoFollow ? "ghost on" : "ghost")}<div class="grow"></div>
 <div class="cycle flex">${icon("loop", 15)}${choose({ project: tr("Проєкт"), section: tr("Секція"), bar: tr("Такт"),...(customCycle?{range:customCycle.join("–")}:{}) }, loopMode, "setCycle(this.value)", tr("Межі циклу"))}</div><div class="flex zoom">${ib("zoom-out", tr("Зменшити масштаб"), "zoomTime(.8)")}${btn(Math.round(100 * zoom) + "%", "fitTimeline()", "ghost mono", `title="${tr("Скинути масштаб")}"`)}${ib("zoom-in", tr("Збільшити масштаб"), "zoomTime(1.25)")}</div>
 </div>${ib("maximize-2", tr("Розгорнути або згорнути доріжки"), "setPanel('top')")}
 </div>
  <div id="arr" class="arr"><div class="canvas" style="min-width:calc(var(--label) + ${len * 76 * zoom}px);width:calc(var(--label) + (100% - var(--label)) * ${Math.max(1, zoom)});--bar:${100 / len}%">
 <div class="trackRow ruler"><div class="label spread" id="label0">${tool("plus", "addTrack()", tr("Доріжка"), "addLane", `aria-label="${tr("Додати доріжку")}"`)}${ib("ellipsis", tr("Параметри доріжки"), "trackOptions()")}</div>
 <div class="strip" id="ribbon">${p.sections.map((z, j) => btn(esc(z.title||sectionLabel(z)), "goBar(" + z.start + ")", "section " + (secAt(p, bar) === z ? "active" : ""), 'style="' + pos(z.start, z.bars) + ";--s:" + markers[z.id] + '" title="' + esc(z.title||sectionLabel(z)) + " · " + (z.start + 1) + "–" + (z.start + z.bars) + '"')).join("")}${range(
   len,
 )
   .map((j) =>
     btn(
       j + 1,
       "goBar(" + j + ")",
        "barNo " + (customCycle&&loop&&loopMode==='range'&&j+1>=customCycle[0]&&j+1<=customCycle[1]?'inRange ':'') + (j === bar ? "here" : ""),
       'style="' + pos(j, 1) + '"',
     ),
   )
   .join(
     "",
   )}</div></div>${p.tracks.map(row).join("")}<div id="playline"></div></div></div>
 </section><div id="resizer" onpointerdown="splitter(event)" ondblclick="split=.55;layoutPanels()" title="${tr("Змінити висоту панелей")}"></div><section id="editor"></section>`;
  wireTimeline();
  document.querySelectorAll("[data-wave]").forEach(async (el) => {
    try {
      const n=p.tracks[+el.closest(".trackRow").dataset.track].notes[+el.dataset.index];
      el.innerHTML = `<span>${esc(soundName(bank[n.src]))}</span>`+waveSvg(await clipBuf(n,p));
    } catch {
      el.textContent = tr("Немає запису");
    }
  });
}

function soundArt() {
  return `<svg class="soundArt" viewBox="0 0 310 96" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="tide"><stop stop-color="#aa79ff" stop-opacity="0"/><stop offset=".23" stop-color="#9f75fe"/><stop offset=".5" stop-color="#e4d7ff"/><stop offset=".76" stop-color="#8f89ff"/><stop offset="1" stop-color="#8a7fff" stop-opacity="0"/></linearGradient></defs>${range(
    34,
  )
    .map(
      (i) =>
        `<path fill="none" stroke="url(#tide)" stroke-width=".85" opacity="${0.28 + i * 0.009}" d="M0 ${51 - i * 0.35} C60 ${42 + i * 0.82},68 ${118 - i * 3.35},117 ${47 - i * 0.77} S175 ${39 + i * 2.7},212 ${62 - i * 1.1} S268 ${13 + i * 2.2},310 49"/>`,
    )
    .join("")}</svg>`;
}
function drawProducer() {
  if(!$("aside")||!editorSession)return;
  let y = proposal,
    s = secAt(p, bar);
  const head = `<div class="head"><div class="spark">${icon("spark", 21)}</div><div class="grow"><h3>CoProducer</h3><small>${coProducer.mixer() && !coProducer.local() ? tr("ШІ · план") : tr("Локально · за правилами")}</small></div>${ib("folder",hosted?tr("Акаунт і кредити"):tr("Проєкти"),"navTo('projects')")}${ib("close", tr("Згорнути"), "producerToggle()")}</div>
  <div id="talk">${producerTools()}<div class="contextLine">${tr("Доріжка")} ${sel+1} · ${esc(current().name)}<br>${tr("Такт ")}${bar+1} / ${bars(p)} · ${ton(p)} · ${p.bpm} BPM</div><button id="keksOpen" class="keksEntry" onclick="projectHandoff.open()" title="${language==='en'?'Manual local handoff, no model API':'Локальний обмін без API ШІ'}"><span>Keks</span><small>${language==='en'?'Work with ChatGPT · 0 credits':'Робота з ChatGPT · 0 кр.'}</small></button>${coProducer.selector()}`;
  if (coProducer.mixer()) return coProducer.draw(head);
  $("aside").innerHTML = head + `
 ${hosted ? localDesk.meter() : ""}
 ${message ? `<div class="bubble pre ${message.includes(tr("Перехід")) ? "warn" : ""}">${esc(message)}${history.length ? btn(icon("undo", 15) + tr("Скасувати зміну"), "recall();message='';drawProducer()", "ghost") : ""}${ib("close", tr("Приховати звіт"), "message='';drawProducer()")}</div>` : ""}
 ${busy ? `<p class="bubble">${tr("Готую план…")}</p>` : y ? `<div class="bubble v"><b>${tr("План ·")} ${y.fresh ? tr("новий проєкт") : tr("такти ") + (1 + y.a / 16) + "–" + y.b / 16}</b><div class="pre">${esc(y.msg)}</div><small>${esc(y.changes)}</small><div class="row">${y.fresh && !config.on ? btn(tr("Ще варіант"), "ask()", "ghost") : ""}${!y.fresh ? btn(icon("play", 14) + tr("До"), "previewPart(p,proposal.a,proposal.b)") : ""}${btn(icon("play", 14) + (y.fresh ? tr("Слухати") : tr("Після")), "previewPart(proposal.x,proposal.a,proposal.b)")}${ib("stop", tr("Зупинити прослуховування"), "stop()")} ${btn(tr("Прийняти"), "approve()", "primary")}${btn(tr("Відхилити"), "stop();proposal=null;drawProducer()", "ghost")}</div></div>` : !message ? `<div class="intro">${soundArt()}<h2>${tr("Що змінимо в біті?")}</h2><p>${tr("Опиши ідею або вибери дію. Спочатку прослухай зміни, потім прийми їх.")}</p></div>` : ""}
 <div class="caption">${tr("Швидкі дії")}</div><div class="v actions">${[tr("Зроби темніше"), tr("Додай піску"), tr("Бас не дерев’яний"), tr("Мелодія не одна"), tr("Переходи зрозумілі")].map((q, i) => btn(icon(["moon", "wind", "audio-waveform", "layers-2", "git-branch"][i], 17) + `<span class="grow">${esc(q)}</span>` + icon("arrow-up-right", 15), "ask(this.querySelector('span').textContent)", "suggestion")).join("")}</div>
 <div class="caption">${tr("Варіації")}</div><div class="variants">${[
   ["workflow", tr("Інша схема"), "scheme"],
   ["sliders-vertical", tr("Інші звуки"), "sounds"],
   ["dice-5", tr("Здивуй мене"), "notes"],
 ]
   .map(([i, q, k]) => tool(i, "dimension('" + k + "')", q, "variant"))
   .join("")}</div>
 <details><summary>${tr("ДНК стилю ·")} ${p.seed}</summary><div class="v"><small>${tr("Параметри наступного біта")}</small>${p.dna.map((v, i) => slider(dnaNames[i], v, 0, 100, 1, "commit(tr('ДНК'),()=>p.dna[" + i + "]=+this.value,true)")).join("")}<small>${esc(describe(p))}</small></div></details>
  <details><summary>${tr("Записи та автори")}</summary><div class="pre small">${esc(credits(y?.x || p))}</div></details>${tool("copy", "promptPanel()", tr("Текстовий бриф"))}</div>
 <div class="compose"><div class="prompt"><textarea aria-label="${tr("Завдання продюсеру")}" placeholder="${tr("Напиши завдання продюсеру…")}" oninput="draft=this.value" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();ask()}">${esc(draft)}</textarea><div class="flex spread">${choose({ all: tr("Увесь проєкт"), section: sectionLabel(s) + " · " + (s.start + 1) + "–" + (s.start + s.bars), bar: tr("Такт ") + (bar + 1) }, scope, "scope=this.value;proposal=null;drawProducer()", tr("Область правок"))}${ib("send", tr("Підготувати план"), "ask()", "primary", busy ? "disabled" : "")}</div></div></div>`;
}
let waveObserver;
function waveCards() {
  waveObserver?.disconnect();
  waveObserver = new IntersectionObserver((entries) =>
    entries.forEach(async (entry) => {
      if (!entry.isIntersecting) return;
      let el = entry.target;
      waveObserver.unobserve(el);
      try {
        el.innerHTML = waveSvg(await decode(el.dataset.sound));
      } catch {
        el.textContent = tr("Не вдалося прочитати звук");
      }
    }),
  );
  document
    .querySelectorAll("[data-sound]")
    .forEach((el) => waveObserver.observe(el));
}

function wireTimeline() {
  const area = $("arr");
  area.querySelectorAll(".trackRow:not(.ruler)").forEach((row, i) => {
    const strip = row.querySelector(".strip"),
      t = p.tracks[i];
    row.dataset.track=i;
    strip.ondragover=e=>{if(e.dataTransfer.types.includes("application/x-studio-sound")) e.preventDefault();};
    strip.ondrop=e=>{
      e.preventDefault();
      const id=e.dataTransfer.getData("application/x-studio-sound");
      if(!Object.hasOwn(bank,id) || t.lock) return;
      focusTrack(i,Math.floor((e.clientX-strip.getBoundingClientRect().left)*bars(p)/strip.clientWidth));
      insertSound(id,t.inst!=="audio");
    };
    row.querySelectorAll(".region").forEach((clip, j) => {
      clip.dataset.index=j;
      clipAction(null,i,j,strip,clip);
      if(clipMode)return;
      clip.oncontextmenu=e=>{e.preventDefault();focusTrack(i,Math.floor((e.clientX-strip.getBoundingClientRect().left)*bars(p)/strip.clientWidth),j);clipTools();};
      clip.onpointerdown = (e) => {
        if (e.pointerType === "touch" || e.button !== 0 || t.lock) return;
        const scale = strip.clientWidth / bars(p),
          audio = t.inst === "audio",
          regions = audio?[]:midiRegions(t),
          z = regions[j],
          start = audio ? t.notes[j].s : z.start * 16,
          end = audio ? start + t.notes[j].d : start + z.bars * 16;
        let shift = 0,
          base = area.scrollLeft,
          changed = false;
        clip.setPointerCapture(e.pointerId);
        clip.onpointermove = (a) => {
          if (Math.abs(a.clientX - e.clientX) < 5 && !changed) return;
          changed = true;
          let bounds = area.getBoundingClientRect();
          if (a.clientX > bounds.right - 20) area.scrollLeft += 12;
          if (a.clientX < bounds.left + $("label0").offsetWidth + 20)
            area.scrollLeft -= 12;
          let step = audio ? 1 : 16;
          shift = clamp(
            Math.round(
              ((a.clientX - e.clientX + area.scrollLeft - base) * 16) /
                (scale * step),
            ) * step,
            -start,
            bars(p) * 16 - end,
          );
          clip.style.transform = "translateX(" + (shift * scale) / 16 + "px)";
          clip.classList.add("moving");
        };
        function clear() {
          clip.style.transform = "";
          clip.classList.remove("moving");
          clip.onpointermove = clip.onpointerup = null;
        }
        clip.onpointercancel = clear;
        clip.onpointerup = (a) => {
          clear();
          if (!changed || !shift) return;
          const duplicate = a.ctrlKey || a.metaKey,
            group = t.notes.filter((n, k) =>
              audio ? j === k : n.s >= start && n.s < end,
            );
          if (
            (!audio && (regions.some(r=>(duplicate || r!==z) && r.start*16<end+shift && (r.start+r.bars)*16>start+shift) ||
              secAt(p,(start+shift)/16)!==secAt(p,(end+shift)/16-1))) ||
            group.some((n) =>
              t.notes.some(
                (m) =>
                  (duplicate || !group.includes(m)) &&
                  (audio || m.n === n.n) &&
                  m.s < n.s + shift + n.d - 0.001 &&
                  m.s + m.d > n.s + shift + 0.001,
              ),
            )
          ) {
            notify(tr("Тут уже є звук. Вибери вільне місце."));
            render();
            return;
          }
          commit(duplicate ? tr("Копія кліпу") : tr("Перенесення кліпу"), () => {
            if(!audio) t.regions=[...regions.filter(r=>duplicate||r!==z),{...z,start:z.start+shift/16}];
            if (duplicate)
              t.notes.push(...group.map((n) => ({ ...n, s: n.s + shift })));
            else group.forEach((n) => (n.s += shift));
            sel = i;
            clipIndex = audio ? (duplicate ? t.notes.length - 1 : j) : 0;
            bar = Math.floor((start + shift) / 16);
            cursor = bar * 16;
            resetPick();
            pane = audio ? "audio" : "notes";
            scrollToBar = true;
          });
        };
      };
    });
  });
}

function miniature(x) {
  let len = bars(x) * 16;
  return `<svg class="miniMap" viewBox="0 0 300 82" preserveAspectRatio="none" aria-hidden="true">${x.tracks
    .filter((t) => t.notes.length)
    .slice(0, 7)
    .map((t, j) => {
      let a = Array(100).fill(0);
      for (let n of t.notes) {
        let i = Math.floor((100 * n.s) / len);
        if (i < 0 || i > 99) continue;
        for (
          let k = i;
          k < Math.min(100, Math.ceil((100 * (n.s + n.d)) / len));
          k++
        )
          a[k] = Math.max(a[k], n.v);
      }
      return (
        '<g fill="' +
        colors[t.kind] +
        '">' +
        a
          .map((v, k) =>
            v
              ? '<rect x="' +
                k * 3 +
                '" y="' +
                (5 + j * 11) +
                '" width="2.5" height="8" rx=".8" opacity="' +
                (0.25 + 0.75 * v) +
                '"/>'
              : "",
          )
          .join("") +
        "</g>"
      );
    })
    .join("")}</svg>`;
}
