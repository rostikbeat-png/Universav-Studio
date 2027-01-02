import { refreshProject, refreshSelection } from './workspace.js';
import { localDesk } from './account.js';
import { ac, audible, live, playing, stop, togglePlay } from './audio.js';
import { stopSound } from './desk.js';
import { resumeRange } from './desktop.js';
import { tr } from './i18n.js';
import { glyphs } from './icons.js';
import { commit, rec, recall, syncOffline } from './io.js';
import { $, clamp, esc, mode, num } from './music.js';
import { bars, clipLevel, keys, wavePicture, waveShape, waveTable } from './offline-core.ts';
import { autoScroll, resetPick, rollA, rollB } from './roll.js';
import { sessionKeys } from './session.js';
import { browserState, documentStore, editorNavigation, editorSelection, editorSettings, hosted,
  playbackState, pref, remember, viewport } from './state.js';

const paths = {
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  scissors2: "M3 3h7v7M14 14h7v7",
  moon2: "M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z",

  logo: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  play: "M6 4l13 8-13 8Z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  stop: "M5 5h14v14H5Z",
  rec: "M12 5a7 7 0 1 1 0 14 7 7 0 1 1 0-14",
  next: "M19 5v14M5 5l11 7-11 7z",
  back: "M5 5v14M19 5L8 12l11 7z",
  loop: "M18 2l3 3-3 3M3 11V9q0-4 4-4h14M6 22l-3-3 3-3m15-3v2q0 4-4 4H3",
  metro: "M3 21h18L15 3H9L3 21zm9-4L21 6M6 15h12",
  undo: "M8 4L3 9l5 5M3 9h11a6 6 0 0 1 0 12h-2",
  redo: "M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h2",
  folder: "M2 5h8l2 3h10v12H2z",
  export: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  studio: "M3 4h10v4H3zM9 10h12v4H9zM3 16h13v4H3z",
  lib: "M3 4v16m5-16v16m5-16v16m3-16 5 16",
  spark:
    "M10 4l2.7 7.3L20 14l-7.3 2.7L10 24l-2.7-7.3L0 14l7.3-2.7zM19 1v7m-3.5-3.5h7",
  mix: "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z",
  plus: "M4 12h16M12 4v16",
  close: "M5 5l14 14M5 19 19 5",
  pen: "M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4",
  keys: "M2 5h20v14H2zM7 5v14m5-14v14m5-14v14M6 6h2v7H6zm10 0h2v7h-2z",
  bass: "M3 12q4-16 9 0t9 0",
  note: "M9 17V5l12-2v12M9 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m12-2a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  drum: "M3 10Q12 6 21 10v9q-9 4-18 0zM3 10q9 5 18 0M5 2l8 6m6-6-4 4M6 12l3 8 4-7 4 7 2-8",
  waves: "M2 7q5-5 10 0t10 0M2 12q5-5 10 0t10 0M2 17q5-5 10 0t10 0",
  mic: "M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8",
  lock: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4",
  open: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0",
  send: "M5 12l7-7 7 7m-7-7v15",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  text: "M4 6h16M4 12h16M4 18h10",
  audio: "M2 11v2m4-7v12m4-15v18m4-13v8m4-11v14m4-9v4",
  heart: "M12 21L3 12C-2 5 7 0 12 6c5-6 14-1 9 6z",
};
const icon = (k, s = 18) =>
  '<svg aria-hidden="true" width="' +
  s +
  '" height="' +
  s +
  '" viewBox="0 0 24 24" fill="' +
  (["rec", "play", "pause", "stop"].includes(k) ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
  (glyphs[k] || '<path d="' + paths[k] + '"/>') +
  "</svg>";
let toastTimer;
function notify(msg) {
  clearTimeout(toastTimer);
  $("toast").textContent = msg;
  $("toast").className = "visible";
  toastTimer = setTimeout(() => ($("toast").className = ""), 4000);
}
function fail(e) {
  console.error(e);
  let msg = tr(e.message || String(e));
  if ($("modal").open && $("err")) $("err").textContent = msg;
  else notify(msg);
}
function modal(title, code) {
  $("modal").innerHTML =
    '<div class="v"><div class="row spread"><h2 id="modalTitle">' +
    esc(title) +
    "</h2>" +
    '<button class="square ghost" title="' + tr("Закрити") + '" aria-label="' + tr("Закрити") + '">' + icon("close") + '</button>' +
    "</div>" +
    code +
    '<div class="warn" id="err"></div></div>';
  $("modal").querySelector("button").onclick = () => $("modal").close();
  // The key that opened the dialog can still be held. It must not press anything in it.
  $("modal").onkeydown = (e) => { if (e.repeat && e.key === "Enter") e.preventDefault(); };
  $("modal").showModal();
  mainControl()?.focus({ preventScroll: true });
}
// A dialog starts where its work starts: at the place it marks itself, the first field or the chosen option, not at Close.
// On a phone a field would bring up the keyboard each time, so a finger chooses the field itself.
function mainControl() {
  const first = $("modal").querySelector("[data-start]") ?? [...$("modal").querySelectorAll("input, select, textarea, button")].slice(1)
    .find((e) => !e.disabled && e.offsetWidth && (e.type !== "radio" || e.checked));
  const typed = first?.matches("textarea, input:not([type=radio], [type=checkbox], [type=range])");
  return typed && matchMedia("(pointer: coarse)").matches ? null : first;
}
let side = pref("producerVisible", true);
function navTo(k) {
  if(k==="projects"&&rec?.state==="recording")return notify(tr("Завершіть запис"));
  if(!documentStore.active && k!=="projects")return;
  stopSound();
  if(k==="projects"){stop();if(hosted)localDesk.flush().catch(fail);}
  editorNavigation.tab = ["studio","library","reference","projects"].includes(k) ? k : "studio";
  browserState.drawer = false;
  viewport.mobileOpen = false;
  refreshProject();
  if(editorNavigation.tab==="projects"){
    if(hosted)localDesk.refresh().catch(fail);
    else syncOffline().catch(fail);
  }
}
function producerToggle() {
  editorNavigation.tab = "studio";
  browserState.drawer = false;
  if (innerWidth <= 1050) {
    side = true;
    viewport.mobileOpen = !viewport.mobileOpen;
  } else {
    side = !side;
    remember("producerVisible", side);
  }
  refreshProject();
}
const toneOptions = () =>
  Object.fromEntries(
    keys.flatMap((k, i) =>
      ["minor", "major"].map((m) => [i + "-" + m, k + " " + mode({ mode: m })]),
    ),
  );
function tempo(v) {
  commit(tr("Темп"), () => {
    let b = num(v, 40, 240);
    for (let t of documentStore.project.tracks)
      if (t.inst === "audio")
        for (let n of t.notes)
          if (!n.sync) n.d = Math.min(bars(documentStore.project) * 16 - n.s, (n.d * b) / documentStore.project.bpm);
    documentStore.project.bpm = b;
  });
}
function goBar(b) {
  resetPick();
  let was = playing;
  stop(false);
  editorNavigation.bar = clamp(b, 0, bars(documentStore.project) - 1);
  playbackState.cursor = editorNavigation.bar * 16;
  editorSelection.note = null;
  viewport.scrollToBar = true;
  refreshSelection();
  if ($("roll")) {
    $("roll").scrollLeft =
      ((editorNavigation.bar - rollA / 16) / (rollB - rollA)) * 16 * $("field").clientWidth;
  }
  if (was) resumeRange();
}
function revealBar() {
  let a = $("arr"),
    w = $("ribbon").offsetWidth / bars(documentStore.project),
    xx = w * editorNavigation.bar;
  if (
    xx < a.scrollLeft ||
    xx + w > a.scrollLeft + a.clientWidth - $("label0").offsetWidth
  )
    a.scrollLeft = Math.max(0, xx - w);
}
// A sound is read once. Its last pictures are kept too: the timeline asks for them at every redraw.
const waves = new WeakMap();
function soundWave(buf) {
  let known = waves.get(buf);
  if (!known) {
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    waves.set(buf, known = { shape: waveShape(channels), pictures: new Map() });
  }
  return known;
}
// What is heard of an audio clip: its sound from the start of the clip to its end, as loud as the fades leave it.
// `step` is the length of a step in seconds, `cross` the crossfades with the clips next to it.
function clipPicture(buf, note, cross, step, pixels) {
  const seconds = note.d * step, length = Math.min(seconds, buf.duration), most = cross ? 30 : length / 2,
    fade = (value, usual) => Math.min(most, Math.max(.001, num(value, 0, 30, usual))),
    clip = { length, fadeIn: fade(note.fadeIn, .003), fadeOut: fade(note.fadeOut, .006),
      crossIn: cross?.crossIn && cross.crossIn * step, crossOut: cross?.crossOut && cross.crossOut * step },
    // A fade shorter than 6 pixels gets no curve.
    part = (time) => pixels * time / seconds < 6 ? 0 : time / seconds,
    fadeIn = part(clip.crossIn ?? clip.fadeIn), fadeOut = part(clip.crossOut ?? clip.fadeOut),
    { shape, pictures } = soundWave(buf), samples = seconds * buf.sampleRate, table = waveTable(shape, samples, pixels),
    key = [table, samples, ...Object.values(clip), fadeIn, fadeOut].join();
  let picture = pictures.get(key);
  if (!picture) {
    const level = clipLevel(clip);
    picture = wavePicture(shape, samples, table, { at: (place) => level(place * seconds), end: length / seconds, fadeIn, fadeOut });
    if (pictures.size > 11) pictures.delete(pictures.keys().next().value);
    pictures.set(key, picture);
  }
  return picture;
}
function waveSvg(buf, pixels = 600) {
  const { shape } = soundWave(buf), { box, wave } = wavePicture(shape, buf.length, waveTable(shape, buf.length, pixels));
  return `<svg viewBox="${box}" preserveAspectRatio="none">${wave.map((d) => `<path fill="currentColor" d="${d}"/>`).join("")}</svg>`;
}
function flip(i, k) {
  commit(
    tr("Доріжка · ") + documentStore.project.tracks[i].name,
    () => (documentStore.project.tracks[i][k] = !documentStore.project.tracks[i][k]),
    true,
  );
  refreshGain();
  refreshProject();
}
function refreshGain() {
  if (live?.x === documentStore.project)
    documentStore.project.tracks.forEach((t, i) => {
      live.bus.strips[i].vol.gain.setTargetAtTime(
        audible(documentStore.project, t) ? t.vol : 0,
        ac.currentTime,
        0.01,
      );
      // An automated pan follows its curve.
      if (!t.curves?.pan) live.bus.strips[i].pan.pan.setTargetAtTime(t.pan, ac.currentTime, 0.01);
    });
}
function focusTrack(i, b = editorNavigation.bar, clip = 0) {
  editorSettings.masterEdit = false;
  editorSelection.reset(i, clip);
  let t = documentStore.project.tracks[i];
  if (t.inst === "audio") editorNavigation.pane = "audio";
  else if (editorNavigation.pane === "audio") editorNavigation.pane = "notes";
  goBar(b);
  if ($("roll")) $("roll").scrollTop = autoScroll();
}
function promptPanel() {
  modal(tr("Бриф проєкту"), '<studio-text-brief style="display:contents"></studio-text-brief>');
}
async function copyPrompt(t) {
  t.select();
  try {
    await navigator.clipboard.writeText(t.value);
    $("err").textContent = tr("Скопійовано");
  } catch {
    $("err").textContent = document.execCommand("copy")
      ? tr("Скопійовано")
      : tr("Натисніть Ctrl+C");
  }
}
document.addEventListener("keydown", (e) => {
  if (
    !documentStore.project || !documentStore.active || editorNavigation.tab === "projects" ||
    $("modal").open ||
    e.repeat ||
    // A slider keeps the focus after it was moved. It takes only the arrows, so the shortcuts still work.
    (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "range")
  )
    return;
  if(sessionKeys(e))return;
  if (e.code === "Space") {
    if (e.target.id === "language") return;
    e.preventDefault();
    togglePlay();
  }
  if (e.code === "KeyL") $("loop").click();
  if (e.code === "KeyM") $("metro").click();
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
    e.preventDefault();
    e.shiftKey ? recall(0, true) : recall();
  }
});
// A list that was opened with the mouse gives the focus back after the choice. Otherwise Space would open it again
// instead of playing. With the keyboard the focus stays.
let opened = null;
document.addEventListener("pointerdown", (e) => { opened = e.target.closest("select"); }, true);
document.addEventListener("change", (e) => {
  if (e.target !== opened || $("modal").open) return;
  opened = null;
  e.target.blur();
});

export { clipPicture, copyPrompt, fail, flip, focusTrack, goBar, icon, modal, navTo, notify, producerToggle,
  promptPanel, refreshGain, revealBar, side, tempo, toneOptions, waveSvg };
