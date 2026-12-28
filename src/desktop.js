let split = pref("split8", 0.61),
  loopMode = "project",
  autoFollow = true,
  peakHold = 0,
  modeButton = false,
  previousRollHeight = 0,
  studioFrame = "",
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
const tool = (i, k, txt, cls = "ghost", attrs = "") =>
  btn(icon(i, 16) + "<span>" + txt + "</span>", k, cls, attrs);
function updateUndo() {
  if ($("undo")) $("undo").disabled = !editHistory.past.length;
  if ($("redo")) $("redo").disabled = !editHistory.future.length;
}
function rename() {
  modal(tr("Назва проєкту"), '<studio-rename style="display:contents"></studio-rename>');
  $("pname").select();
}
function helpPanel() {
  modal(tr("Робота у студії"), "<studio-help-dialog></studio-help-dialog>");
}
function masthead() {
  return '<header><studio-header style="display:contents"></studio-header></header>';
}
function transport() {
  return '<studio-transport style="display:contents"></studio-transport>';
}
function render() {
  paintSaveNotice();
  if (!["studio","library","projects","reference"].includes(tab)) tab="studio";
  if(tab==="projects" || !documentStore.active){
    tab="projects";
    $("app").innerHTML=homeMasthead()+'<main class="homePage page" id="main"></main>';
    projectPanel();
    studioBridge.notify();
    return;
  }
  // Finish a half typed value first. Otherwise its edit would run while the page is being replaced
  // below, and render again in the middle of it.
  if (document.activeElement?.closest("#app")) document.activeElement.blur();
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
  const frame = `<div class="workspace ${leftProducer?"flip":""} ${side && studio ? "" : "hidden"}">
      ${left?`<div id="browser"></div><div class="grip leftGrip" onpointerdown="resizeSide(event,true)"></div>`:""}
      <main class="${studio ? "desk" : "page"}" id="main"></main>
      ${modalSide || (compact() && left) ? `<button class="shade" onclick="${modalSide?'producerToggle()':'toggleBrowser()'}" aria-label="${tr("Закрити панель")}"></button>` : ""}
      ${studio&&side?`<div class="grip" onpointerdown="resizeSide(event,false)"></div>`:""}
      <aside id="aside" class="${modalSide ? "open" : ""}"></aside></div>`;
  // While the panels stay the same, the timeline stays in the page and updates only what changed.
  // Rebuilding it for every edit is the slowest part in a large project.
  const key = [documentStore.project.id, language, frame].join("|"),
    timeline = studio && key === studioFrame ? document.querySelector("#main > studio-timeline") : null,
    kept = !!timeline && !!scr;
  studioFrame = studio ? key : "";
  if (kept) document.querySelector("#app > studio-transport").outerHTML = transport();
  else $("app").innerHTML = masthead() + transport() + frame;
  updateUndo();
  // Sizes and side panels come first: reading a scroll position then needs one layout, not three.
  layoutPanels();
  drawProducer();
  if (tab === "studio") {
    if(left) {paintBrowser();$("sounds").scrollTop=browserScroll;}
    if (kept) refreshTimeline(timeline);
    else arrange();
    editor();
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
  if ($("talk")) $("talk").scrollTop = oldAside;
  transportUI();
  let active = document.querySelector("nav .active");
  if (active) active.scrollIntoView({ block: "nearest", inline: "nearest" });
  studioBridge.notify();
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
  const button = $(k);
  if (!button || button.getAttribute("aria-pressed") === String(on)) return;
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
}
const dbText = (n) =>
  n > 1e-5 ? (20 * Math.log10(n)).toFixed(1) + " dB" : "−∞ dB";
function transportUI(pk = 0, right = pk) {
  if (!$("play")) return;
  if ($("play").dataset.run !== String(playing)) {
    $("play").dataset.run = playing;
    $("play").setAttribute("aria-pressed", String(playing));
    $("play").innerHTML = icon(playing ? "pause" : "play", 19);
  }
  buttonState("recordTake", rec?.state === "recording");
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
  return projectCycleRange(p, bar, loop, loopMode, customCycle);
}
function resumeRange() {
  let [a, b] = cycleRange();
  play(p, cursor < a || cursor >= b ? a : cursor, b, a).catch(fail);
}
function trackOptions(i = editorSelection.track) {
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
    editorSelection.track = p.tracks.push(t) - 1;
    pane = t.inst === "audio" ? "audio" : "notes";
    editorSelection.clip = 0;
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
    editorSelection.track = clamp(editorSelection.track, 0, p.tracks.length - 1);
    resetPick();
    editorSelection.clip = 0;
  });
}
function timelineLane(t, index) {
  let instrument = instruments[t.inst];
  if (t.inst === 'sample') instrument = tr(bank[t.sample]?.cat) || instrument;
  if (t.inst === 'drum') {
    if (index !== 0) instrument = tr("Перкусія");
    else if (Object.keys(t.map).length) instrument = kitNames[p.kit] || instrument;
  }
  return {
    track:t, selected:index === editorSelection.track, armed:t === armedTrack, audible:audible(p,t),
    color:colors[t.kind], icon:icons[t.kind], instrument,
    effects:t.rack.filter(x => x.on).map(x => fxnames[x.id] || x.id),
    regions:t.inst === 'audio' ? [] : midiRegions(t),
    sounds:t.inst === 'audio' ? t.notes.map(n => soundName(bank[n.src])) : [],
  };
}
function arrange() {
  $("main").innerHTML = '<studio-timeline style="display:contents"></studio-timeline><section id="editor"></section>';
}
function refreshTimeline(timeline) {
  // As after a rebuild, a drag that was still going on ends.
  for (const clip of timeline.querySelectorAll(".region")) clip.onpointercancel?.();
  timeline.refresh();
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
  if(!$("aside")||!documentStore.active)return;
  let y = proposal,
    s = secAt(p, bar);
  const head = `<div class="head"><div class="spark">${icon("spark", 21)}</div><div class="grow"><h3>CoProducer</h3><small>${coProducer.mixer() && !coProducer.local() ? tr("ШІ · план") : tr("Локально · за правилами")}</small></div>${ib("folder",hosted?tr("Акаунт і кредити"):tr("Проєкти"),"navTo('projects')")}${ib("close", tr("Згорнути"), "producerToggle()")}</div>
  <div id="talk">${producerTools()}<div class="contextLine">${tr("Доріжка")} ${editorSelection.track+1} · ${esc(current().name)}<br>${tr("Такт ")}${bar+1} / ${bars(p)} · ${ton(p)} · ${p.bpm} BPM</div><button id="keksOpen" class="keksEntry" onclick="projectHandoff.open()" title="${language==='en'?'Manual local handoff, no model API':'Локальний обмін без API ШІ'}"><span>Keks</span><small>${language==='en'?'Work with ChatGPT · 0 credits':'Робота з ChatGPT · 0 кр.'}</small></button>${coProducer.selector()}`;
  if (coProducer.mixer()) return coProducer.draw(head);
  $("aside").innerHTML = head + `
 ${hosted ? '<studio-credits style="display:contents"></studio-credits>' : ""}
 ${message ? `<div class="bubble pre ${message.includes(tr("Перехід")) ? "warn" : ""}">${esc(message)}${editHistory.past.length ? btn(icon("undo", 15) + tr("Скасувати зміну"), "recall();message='';drawProducer()", "ghost") : ""}${ib("close", tr("Приховати звіт"), "message='';drawProducer()")}</div>` : ""}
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

function moveTimelineClip(e, i, j) {
  const area = $("arr"), clip = e.currentTarget, strip = clip.parentElement, t = p.tracks[i];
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
    // The clip stays in the page, so the browser would also click it now and select it instead of the result.
    const swallow = (event) => event.stopImmediatePropagation();
    addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", swallow, true));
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
      editorSelection.track = i;
      editorSelection.clip = audio ? (duplicate ? t.notes.length - 1 : j) : 0;
      bar = Math.floor((start + shift) / 16);
      cursor = bar * 16;
      resetPick();
      pane = audio ? "audio" : "notes";
      scrollToBar = true;
    });
  };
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
