import { refreshProject, refreshSelection, refreshViewport } from './workspace.js';
import { audible, decode, live, play, playing } from './audio.js';
import { browserVisible, browserWidth, midiRegions, producerWidth } from './desk.js';
import { tr } from './i18n.js';
import { commit, rec } from './io.js';
import { showMaster } from './mixing.js';
import { instrumentName } from './dock.js';
import { $, bank, clamp, colors, copy, fxnames, icons, instruments, kitNames, soundName } from './music.js';
import { bars, clipPlacement, markCrossfades, projectCycleRange, secAt, unit } from './offline-core.ts';
import { editor, lightNotes, resetPick, rollA, rollB } from './roll.js';
import { customCycle } from './session.js';
import { showStage } from './stage.js';
import { browserState, documentStore, editHistory, editorNavigation, editorSelection, layoutState, playbackState, remember, sessionState, viewport } from './state.js';
import { fail, icon, modal, notify, producerToggle, waveSvg } from './ui.js';

let modeButton = false,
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
function transport() {
  return '<studio-transport style="display:contents"></studio-transport>';
}
function layoutPanels() {
  let m = $("main");
  if (!m?.classList.contains("desk")) return;
  m.dataset.mode = editorNavigation.panelState;
  m.style.setProperty("--split", layoutState.split * 100 + "%");
  m.parentNode.style.setProperty("--leftWidth",browserWidth+"px");
  m.parentNode.style.setProperty("--rightWidth",producerWidth+"px");
  m.style.setProperty("--label",smallScreen()?"132px":m.clientWidth<760?"186px":"212px");
  m.dataset.lanes = layoutState.laneHeight;
  m.style.setProperty("--lane",lanePixels()+"px");
}
// The height of every track in pixels. The middle one fits the window, low ones show more tracks at once, high ones
// more of the notes and waves.
function lanePixels() {
  if (smallScreen()) return 64;
  return { low: matchMedia("(pointer: coarse)").matches ? 56 : 48, high: 168 }[layoutState.laneHeight] ?? (innerHeight > 820 ? 96 : 84);
}
// Low, middle, high and low again. What the user looks at stays in its place: the selected track or the first visible one.
function resizeLanes() {
  const sizes = ["low", "medium", "high"], scroller = $("arr"), box = scroller.getBoundingClientRect(),
    rows = [...scroller.querySelectorAll("[data-track]")],
    seen = rows.filter((row) => row.getBoundingClientRect().bottom > box.top + 54 && row.getBoundingClientRect().top < box.bottom),
    row = seen.includes(rows[editorSelection.track]) ? rows[editorSelection.track] : seen[0], top = row?.getBoundingClientRect().top;
  layoutState.laneHeight = sizes[(sizes.indexOf(layoutState.laneHeight) + 1) % sizes.length];
  remember("laneHeight", layoutState.laneHeight);
  layoutPanels();
  if (row) scroller.scrollTop += row.getBoundingClientRect().top - top;
}
function setPanel(v) {
  editorNavigation.panelState = editorNavigation.panelState === v ? "both" : v;
  refreshProject();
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
  if ($("main")?.classList.contains("desk") && !!$("browser")!==(compact()?browserState.drawer:browserVisible)) return refreshProject();
  layoutPanels();
  if ($("roll")) refreshProject();
  transportUI();
});
function fitTimeline() {
  const w=$("arr").clientWidth-$("label0").offsetWidth;
  viewport.zoom=clamp(w/(bars(documentStore.project)*76),.005,1);
  $("arr").scrollLeft = 0;
  refreshViewport();
}
function zoomTime(f) {
  viewport.zoom = clamp(viewport.zoom * f, 0.05, 6);
  viewport.scrollToBar = true;
  refreshViewport();
}
function buttonState(k, on) {
  const button = $(k);
  if (!button || button.getAttribute("aria-pressed") === String(on)) return;
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
}
const dbText = (n) =>
  n > 1e-5 ? (20 * Math.log10(n)).toFixed(1) + " dB" : "−∞ dB";
// While the song plays, the browser leads a line on its own: evenly in every frame, also when the page is busy.
// The audio clock gives the moment `began` and corrects it. At rest the line stands on a whole pixel, so it is sharp.
// `at` is the pixel of a step.
const moves = new WeakMap();
function moveLine(line, at, began) {
  let move = moves.get(line);
  if (began === null) {
    line.style.transform = "translateX(" + Math.round(at(playbackState.cursor) * devicePixelRatio) / devicePixelRatio + "px)";
    move?.cancel();
    moves.delete(line);
    return;
  }
  const { from, first, end, loops, step } = live.path, length = end - first,
    way = [first, end].map((s) => "translateX(" + at(s) + "px)"), id = way.join();
  if (move?.id !== id) {
    move?.cancel();
    move = line.animate(way.map((transform) => ({ transform })), { id, fill: "both", duration: Math.max(0, length * step),
      iterations: loops ? Infinity : 1, iterationStart: loops ? (from - first) / length : 0 });
    move.startTime = began;
    moves.set(line, move);
    // A difference of less than one block of the audio clock is only its noise.
  } else if (Math.abs(move.startTime - began) > 10) move.startTime = began;
}
// Runs for every new level of the sound during playback. It reads all sizes before the first change: a size read after
// a change makes the browser lay out the page once more.
function transportUI(pk = 0, right = pk) {
  const began = playing && live ? live.began() : null;
  // The pages without a bar play too: a line runs over the card of the project.
  if (!$("play")) return showStage(began);
  const line = $("playline"), scroller = line && $("arr"), needle = $("needle"),
    ribbon = line && $("ribbon").offsetWidth, label = line && $("label0").offsetWidth,
    seen = line && scroller.clientWidth, shift = line && scroller.scrollLeft,
    field = needle && $("field").getBoundingClientRect().width;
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
  if (line) {
    const at = (s) => (s / (16 * bars(active))) * ribbon, x = at(playbackState.cursor);
    moveLine(line, (s) => label + at(s), began);
    moveLine($("playhead"), at, began);
    if (playing && layoutState.autoFollow && seen > 0 && (x > shift + seen - label - 10 || x < shift - 4))
      scroller.scrollLeft = Math.max(0, x - 45);
  }
  if (needle) {
    needle.hidden = playbackState.cursor < rollA || playbackState.cursor >= rollB;
    moveLine(needle, (s) => ((s - rollA) / (rollB - rollA)) * field, began);
  }
  lightNotes();
  showStage(began);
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
  refreshSelection();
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
// The first seven tracks have fixed roles, so they lose only what is in them. One undo brings everything back.
function removeTrack(i) {
  const t = documentStore.project.tracks[i], remove = i >= 7;
  if (t.lock) return notify(tr("Спершу розблокуйте доріжку"));
  if (!remove && !t.notes.length && !t.regions?.length) return;
  commit((remove ? tr("Видалити ") : tr("Очистити ")) + t.name, () => {
    if (remove) documentStore.project.tracks.splice(i, 1);
    else { t.notes = []; delete t.regions; }
    editorSelection.track = clamp(editorSelection.track, 0, documentStore.project.tracks.length - 1);
    resetPick();
    editorSelection.clip = 0;
  });
  notify((remove ? tr("Доріжку видалено. ") : tr("Доріжку очищено. ")) + tr("Повернути: Ctrl+Z"));
}
// A clip as the subject of the next request to the producer.
function sendClip(track, from, to) {
  if (!$("aside")?.offsetWidth) producerToggle();
  const data = new DataTransfer();
  data.setData("application/x-studio-clip", JSON.stringify({ track: track + 1, from, to }));
  document.querySelector("studio-producer")?.firstElementChild?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
}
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
  const own = instrumentName(t);
  if (own) instrument = own;
  else if (t.inst === 'drum') {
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
  // The element stays, so the chat keeps the typed text, the focus and the place in the messages.
  const chat = $("aside").querySelector("studio-producer");
  if (chat) return chat.refresh();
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
    if (changed && $("aside")?.contains(document.elementFromPoint(a.clientX, a.clientY)))
      return sendClip(i, Math.floor(start / 16) + 1, Math.min(bars(documentStore.project), Math.ceil(end / 16)));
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
      (audio ? clipPlacement(t.notes, t.notes[j], start + shift, undefined, duplicate) === "blocked" : group.some((n) =>
        t.notes.some(
          (m) =>
            (duplicate || !group.includes(m)) &&
            m.n === n.n &&
            m.s < n.s + shift + n.d - 0.001 &&
            m.s + m.d > n.s + shift + 0.001,
        ),
      ))
    ) {
      notify(tr("Тут уже є звук. Вибери вільне місце."));
      refreshViewport();
      return;
    }
    commit(duplicate ? tr("Копія кліпу") : tr("Перенесення кліпу"), () => {
      if(!audio) t.regions=[...regions.filter(r=>duplicate||r!==z),{...z,start:z.start+shift/16}];
      if (duplicate)
        t.notes.push(...group.map((n) => ({ ...n, s: n.s + shift })));
      else group.forEach((n) => (n.s += shift));
      // Audio clips that overlap now fade into each other.
      if (audio) markCrossfades(t.notes, duplicate ? t.notes.at(-1) : t.notes[j]);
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

export { arrange, removeTrack, sendClip, refreshTimeline, transport, clearLane, cloneTrack, compact, cycleRange, dbText, dialogTrack, drawProducer, fitTimeline,
  helpPanel, layoutPanels, markers, moveTimelineClip, rename, resumeRange, setCycle, setPanel,
  resizeLanes, setTrackName, smallScreen, splitter, timelineLane, timerLabel, toggleLoop, trackOptions,
  transportUI, updateUndo, waveCards, zoomTime };
