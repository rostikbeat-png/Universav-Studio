import { referencePanel } from './analysis.js';
import { audible, decode, live, play, playing } from './audio.js';
import { coProducer } from './coproducer.js';
import { browserVisible, browserWidth, midiRegions, paintBrowser, producerWidth, resizeSide,
  soundPlace, soundStock, toggleBrowser } from './desk.js';
import { language, tr } from './i18n.js';
import { commit, paintSaveNotice, rec } from './io.js';
import { showMaster } from './mixing.js';
import { $, bank, clamp, colors, copy, fxnames, icons, instruments, kitNames, soundName } from './music.js';
import { bars, projectCycleRange, secAt, unit } from './offline-core.ts';
import { homeMasthead, library, projectPanel } from './panels.js';
import { autoScroll, editor, noteH, resetPick, rollA, rollB } from './roll.js';
import { customCycle } from './session.js';
import { browserState, documentStore, editHistory, editorNavigation, editorSelection, homeState,
  layoutState, playbackState, pref, remember, sessionState, viewport } from './state.js';
import { fail, icon, modal, notify, producerToggle, revealBar, side, waveSvg } from './ui.js';
import { notifyViews } from './view-store.js';

let modeButton = false,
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
// What changed says which side panels stay as they are:
// "view" only the look of the timeline or the editor, for example zoom or the selected notes,
// "place" the selected track, bar, clip or cycle: the producer works on it, the sound list does not change.
// Without it everything can be different, for example after an edit. The sound list then stays while the library is the same.
function render(changed) {
  paintSaveNotice();
  if (!["studio","library","projects","reference"].includes(editorNavigation.tab)) editorNavigation.tab="studio";
  if(editorNavigation.tab==="projects" || !documentStore.active){
    editorNavigation.tab="projects";
    $("app").innerHTML=homeMasthead()+'<main class="homePage page" id="main"></main>';
    projectPanel();
    notifyViews();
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
  let modalSide = viewport.mobileOpen && compact(), studio=editorNavigation.tab==="studio";
  const left=studio && (compact()?browserState.drawer:browserVisible);
  const frame = `<div class="workspace ${homeState.leftProducer?"flip":""} ${side && studio ? "" : "hidden"}">
      ${left?`<div id="browser"></div><div class="grip leftGrip"></div>`:""}
      <main class="${studio ? "desk" : "page"}" id="main"></main>
      ${modalSide || (compact() && left) ? `<button class="shade" aria-label="${tr("Закрити панель")}"></button>` : ""}
      ${studio&&side?`<div class="grip"></div>`:""}
      <aside id="aside" class="${modalSide ? "open" : ""}"></aside></div>`;
  // While the panels stay the same, the timeline stays in the page and updates only what changed.
  // Rebuilding it for every edit is the slowest part in a large project.
  const key = [documentStore.project.id, language, frame].join("|"),
    timeline = studio && key === studioFrame ? document.querySelector("#main > studio-timeline") : null,
    kept = !!timeline && !!scr;
  studioFrame = studio ? key : "";
  if (kept) document.querySelector("#app > studio-transport").refresh();
  else {
    $("app").innerHTML = masthead() + transport() + frame;
    for (const grip of $("app").querySelectorAll(".workspace > .grip")) {
      grip.onpointerdown = event => resizeSide(event, grip.classList.contains("leftGrip"));
    }
    const shade = $("app").querySelector(".workspace > .shade");
    if (shade) shade.onclick = modalSide ? producerToggle : toggleBrowser;
  }
  updateUndo();
  // Sizes and side panels come first: reading a scroll position then needs one layout, not three.
  layoutPanels();
  if (!kept || changed !== "view") drawProducer();
  if (editorNavigation.tab === "studio") {
    // The list has its own filter, page and scroll position. It is made again only when a sound came or went.
    if(left && kept && (changed || $("browser").dataset.stock===soundStock())) $("browser").querySelector(".destination").textContent=soundPlace();
    else if(left) {paintBrowser();$("sounds").scrollTop=browserScroll;}
    if (kept) refreshTimeline(timeline);
    else arrange();
    editor();
    $("arr").scrollLeft = sx;
    $("arr").scrollTop = sy;
    if (viewport.scrollToBar) {
      revealBar();
      viewport.scrollToBar = false;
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
          ((editorNavigation.bar - rollA / 16) / (rollB - rollA)) * 16 * $("field").clientWidth;
      }
    }
    previousRollHeight = $("roll")?.clientHeight || 0;
    if ($("mix")) $("body").scrollLeft = oldMix;
  } else if (editorNavigation.tab === "library") library();
  else if (editorNavigation.tab === "projects") projectPanel();
  else referencePanel();
  if ($("talk") && !(kept && changed === "view")) $("talk").scrollTop = oldAside;
  transportUI();
  let active = document.querySelector("nav .active");
  if (active) active.scrollIntoView({ block: "nearest", inline: "nearest" });
  notifyViews();
}
function layoutPanels() {
  let m = $("main");
  if (!m?.classList.contains("desk")) return;
  m.dataset.mode = editorNavigation.panelState;
  m.style.setProperty("--split", layoutState.split * 100 + "%");
  m.parentNode.style.setProperty("--leftWidth",browserWidth+"px");
  m.parentNode.style.setProperty("--rightWidth",producerWidth+"px");
  m.style.setProperty("--label",smallScreen()?"136px":m.clientWidth<760?"190px":"215px");
  m.style.setProperty("--lane",smallScreen()?"65px":innerHeight>900?"96px":"84px");
}
function setPanel(v) {
  editorNavigation.panelState = editorNavigation.panelState === v ? "both" : v;
  render();
}
function splitter(e) {
  if (editorNavigation.panelState !== "both") return;
  e.preventDefault();
  let handle = e.currentTarget,
    box = $("main").getBoundingClientRect();
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (a) => {
    layoutState.split = clamp((a.clientY - box.top) / box.height, 0.25, 0.74);
    layoutPanels();
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
    remember("split8", layoutState.split);
  };
}
window.addEventListener("resize", () => {
  if (!documentStore.project) return;
  if (!compact()) viewport.mobileOpen = browserState.drawer = false;
  if ($("main")?.classList.contains("desk") && !!$("browser")!==(compact()?browserState.drawer:browserVisible)) return render();
  layoutPanels();
  if ($("roll")) render();
  transportUI();
});
function fitTimeline() {
  const w=$("arr").clientWidth-$("label0").offsetWidth;
  viewport.zoom=clamp(w/(bars(documentStore.project)*76),.005,1);
  $("arr").scrollLeft = 0;
  render("view");
}
function zoomTime(f) {
  viewport.zoom = clamp(viewport.zoom * f, 0.05, 6);
  viewport.scrollToBar = true;
  render("view");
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
  buttonState("loop", playbackState.loop);
  buttonState("metro", playbackState.metro);
  let active = live?.x || documentStore.project,
    step = Math.floor(playbackState.cursor);
  $("position").textContent = [
    Math.floor(step / 16) + 1,
    (Math.floor(step / 4) % 4) + 1,
    (step % 4) + 1,
  ]
    .map(two)
    .join(".");
  $("elapsed").textContent = timerLabel(playbackState.cursor * unit(active), true);
  showMaster(pk, right);
  if ($("playline")) {
    let ratio = playbackState.cursor / (16 * bars(active)),
      a = $("arr"),
      x = ratio * $("ribbon").offsetWidth;
    $("playline").style.left = $("label0").offsetWidth + x + "px";
    if (
      playing &&
      layoutState.autoFollow &&
      a.clientWidth > 0 &&
      (x > a.scrollLeft + a.clientWidth - $("label0").offsetWidth - 10 ||
        x < a.scrollLeft - 4)
    )
      a.scrollLeft = Math.max(0, x - 45);
  }
  if ($("needle")) {
    let pos = (playbackState.cursor - rollA) / (rollB - rollA);
    $("needle").hidden = pos < 0 || pos >= 1;
    $("needle").style.left = 100 * pos + "%";
  }
  if ($("drumgrid") && $("drumgrid").dataset.step !== String(step)) {
    $("drumgrid").dataset.step = step;
    document
      .querySelectorAll(".pad.now")
      .forEach((el) => el.classList.remove("now"));
    if (playing && Math.floor(step / 16) === editorNavigation.bar)
      document
        .querySelectorAll(".st" + (step % 16))
        .forEach((el) => el.classList.add("now"));
  }
}
function setCycle(mode) {
  layoutState.loopMode = mode;
  playbackState.loop = true;
  if (playing) resumeRange();
  render("place");
}
function toggleLoop() {
  playbackState.loop = !playbackState.loop;
  if (playing && live?.x === documentStore.project) resumeRange();
  transportUI();
}
function cycleRange() {
  return projectCycleRange(documentStore.project, editorNavigation.bar, playbackState.loop, layoutState.loopMode, customCycle);
}
function resumeRange() {
  let [a, b] = cycleRange();
  play(documentStore.project, playbackState.cursor < a || playbackState.cursor >= b ? a : playbackState.cursor, b, a).catch(fail);
}
let dialogTrack = 0;
function trackOptions(i = editorSelection.track) {
  dialogTrack = i;
  modal(documentStore.project.tracks[i].name, '<studio-track-options style="display:contents"></studio-track-options>');
}
function setTrackName(i, name) {
  let n = name.trim();
  if (!n || documentStore.project.tracks[i].lock) {
    $("err").textContent = tr("Вкажіть назву та розблокуйте доріжку.");
    return;
  }
  $("modal").close();
  commit(tr("Назва"), () => (documentStore.project.tracks[i].name = n));
}
function cloneTrack(i) {
  $("modal").close();
  if (documentStore.project.tracks.length >= 80) return notify(tr("Досягнуто 80 доріжок"));
  commit(tr("Копія доріжки"), () => {
    let t = copy(documentStore.project.tracks[i]);
    t.name += " · 2";
    t.lock = false;
    t.mute = true;
    t.solo = false;
    resetPick();
    editorSelection.track = documentStore.project.tracks.push(t) - 1;
    editorNavigation.pane = t.inst === "audio" ? "audio" : "notes";
    editorSelection.clip = 0;
  });
  $("arr").scrollTop = $("arr").scrollHeight;
}
function clearLane(i, remove) {
  let t = documentStore.project.tracks[i];
  if (t.lock) {
    $("err").textContent = tr("Спершу розблокуйте доріжку");
    return;
  }
  if (!confirm((remove ? tr("Видалити ") : tr("Очистити ")) + t.name + "?")) return;
  $("modal").close();
  commit(t.name, () => {
    if (remove) documentStore.project.tracks.splice(i, 1);
    else {t.notes = []; delete t.regions;}
    editorSelection.track = clamp(editorSelection.track, 0, documentStore.project.tracks.length - 1);
    resetPick();
    editorSelection.clip = 0;
  });
}
function timelineLane(t, index) {
  let instrument = instruments[t.inst];
  if (t.inst === 'sample') instrument = tr(bank[t.sample]?.cat) || instrument;
  if (t.inst === 'drum') {
    if (index !== 0) instrument = tr("Перкусія");
    else if (Object.keys(t.map).length) instrument = kitNames[documentStore.project.kit] || instrument;
  }
  return {
    track:t, selected:index === editorSelection.track, armed:t === sessionState.armedTrack, audible:audible(documentStore.project,t),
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

function drawProducer() {
  if(!$("aside")||!documentStore.active)return;
  coProducer.prepare();
  // A new element: a consent given for the old request must not stay ticked.
  $("aside").innerHTML = '<studio-producer style="display:contents"></studio-producer>';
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
  const area = $("arr"), clip = e.currentTarget, strip = clip.parentElement, t = documentStore.project.tracks[i];
  if (e.pointerType === "touch" || e.button !== 0 || t.lock) return;
  const scale = strip.clientWidth / bars(documentStore.project),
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
      bars(documentStore.project) * 16 - end,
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
    // A moved MIDI clip is a new element and gets no click, so a click elsewhere must pass.
    const swallow = (event) => { if (strip.contains(event.target)) event.stopImmediatePropagation(); };
    addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", swallow, true));
    const duplicate = a.ctrlKey || a.metaKey,
      group = t.notes.filter((n, k) =>
        audio ? j === k : n.s >= start && n.s < end,
      );
    if (
      (!audio && (regions.some(r=>(duplicate || r!==z) && r.start*16<end+shift && (r.start+r.bars)*16>start+shift) ||
        secAt(documentStore.project,(start+shift)/16)!==secAt(documentStore.project,(end+shift)/16-1))) ||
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
      render("view");
      return;
    }
    commit(duplicate ? tr("Копія кліпу") : tr("Перенесення кліпу"), () => {
      if(!audio) t.regions=[...regions.filter(r=>duplicate||r!==z),{...z,start:z.start+shift/16}];
      if (duplicate)
        t.notes.push(...group.map((n) => ({ ...n, s: n.s + shift })));
      else group.forEach((n) => (n.s += shift));
      editorSelection.track = i;
      editorSelection.clip = audio ? (duplicate ? t.notes.length - 1 : j) : 0;
      editorNavigation.bar = Math.floor((start + shift) / 16);
      playbackState.cursor = editorNavigation.bar * 16;
      resetPick();
      editorNavigation.pane = audio ? "audio" : "notes";
      viewport.scrollToBar = true;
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

export { clearLane, cloneTrack, compact, cycleRange, dbText, dialogTrack, drawProducer, fitTimeline,
  helpPanel, layoutPanels, markers, moveTimelineClip, rename, render, resumeRange, setCycle, setPanel,
  setTrackName, smallScreen, splitter, timelineLane, timerLabel, toggleLoop, trackOptions,
  transportUI, updateUndo, waveCards, zoomTime };
