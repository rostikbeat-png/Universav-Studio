import { refreshProject, refreshViewport } from './workspace.js';
import { audible, cache, clipBuf, decode, live, playing } from './audio.js';
import { setPanel, smallScreen, transportUI } from './desktop.js';
import { audioPanel, audition, current, fxPanel, guard, lyricsPanel, noteClick } from './editor.js';
import { language, tr } from './i18n.js';
import { commit, download, projectFile, rec } from './io.js';
import { mixPanel } from './mixing.js';
import { $, avg, clamp, colors, copy, idsOf, num } from './music.js';
import { bars, pitch } from './offline-core.ts';
import { documentStore, editorNavigation, editorSelection, editorSettings, gridSettings,
  playbackState, viewport } from './state.js';
import { fail, modal, notify, producerToggle, waveSvg } from './ui.js';

let rollA = 0,
  rollB = 64,
  noteH = 18;
function resetPick() {
  editorSelection.clearNotes();
}
function selection() {
  return editorSelection.indices(current());
}
// The open pane stays in the page and updates only what changed. Another pane, track or project gets a new one.
let paneKey = "";
function showPane(html, keep = true) {
  // As after a rebuild, a drag that was still going on ends.
  endRoll?.();
  const key = [documentStore.project.id, language, editorSelection.track, editorSettings.masterEdit, html].join("|"),
    body = $("body");
  if (keep && key === paneKey && body.firstChild) for (const tag of new Set(html.match(/<studio-[\w-]+/g))) body.querySelector(tag.slice(1)).refresh();
  else body.innerHTML = html;
  paneKey = key;
}
function editor() {
  let t = current(),
    audio = t.inst === "audio";
  if (audio && editorNavigation.pane === "notes") editorNavigation.pane = "audio";
  if (!audio && editorNavigation.pane === "audio") editorNavigation.pane = "notes";
  $("editor").style.setProperty("--c", colors[t.kind]);
  if ($("body")) {
    $("editor").querySelector("studio-editor-tabs").refresh();
    $("body").className = editorNavigation.pane;
  } else $("editor").innerHTML =
    '<studio-editor-tabs class="editorTop flex"></studio-editor-tabs><div id="body" class="' + editorNavigation.pane + '"></div>';
  ({
    notes: drawRoll,
    mix: mixPanel,
    fx: fxPanel,
    audio: audioPanel,
    lyrics: lyricsPanel,
  })[editorNavigation.pane]();
  const wave = $("body").querySelector(".clipWave");
  if (wave) clipBuf(t.notes[editorSelection.clip],documentStore.project).then(b => { if (wave.isConnected) wave.innerHTML = waveSvg(b); }).catch(fail);
}
function autoScroll() {
  const notes = current().notes.filter((n) => n.s >= rollA && n.s < rollB);
  let center = notes.length
    ? avg(notes.map((n) => n.n))
    : current().kind === 1
      ? 36
      : 65;
  return (127.5 - center) * noteH - ($("roll").clientHeight - 24) / 2;
}
function visibleBarCount() {
  return current().inst === "drum" ? 1 : smallScreen() ? Math.min(2, gridSettings.spanBars) : gridSettings.spanBars;
}
// What sounds now is lit: the notes under the playhead, their keys and the keys that the user holds.
const heldKeys = new Map();
let lit = [], litNames = "";
function holdKey(n, by) {
  const count = (heldKeys.get(n) ?? 0) + by;
  if (count > 0) heldKeys.set(n, count);
  else heldKeys.delete(n);
  lightNotes();
}
function lightNotes() {
  const body = $("body");
  if (!body?.classList.contains("notes")) return;
  const x = documentStore.project, t = current(), step = playbackState.cursor, names = new Set();
  for (const n of heldKeys.keys()) names.add("key-" + n);
  if (playing && live?.x === x && audible(x, t))
    for (const [i, { s, d, n, muted }] of t.notes.entries()) {
      const from = s + (Number.isInteger(s) && s % 2 ? x.swing : 0);
      // A short hit stays lit for one step, otherwise nobody could see it.
      if (!muted && step >= from && step < from + Math.max(1, d)) names.add("key-" + n).add("note-" + i);
    }
  const now = [...names].join();
  if (now === litNames && lit.every((e) => e.isConnected)) return;
  for (const e of lit) delete e.dataset.now;
  lit = [...names].map((name) => body.querySelector('[data-sound="' + name + '"]')).filter(Boolean);
  for (const e of lit) e.dataset.now = "";
  litNames = now;
}
function drawRoll() {
  const t = current(), dr = t.inst === "drum", count = visibleBarCount();
  rollA = Math.floor(editorNavigation.bar / count) * count * 16;
  rollB = Math.min(bars(documentStore.project) * 16, rollA + 16 * count);
  noteH = smallScreen() ? 23 : innerHeight < 820 && editorNavigation.panelState === "both" ? 15 : 18;
  showPane('<studio-dock-instrument></studio-dock-instrument><div class="dockGrid">' +
    '<studio-note-tools class="noteTools"></studio-note-tools>' +
    (dr ? '<studio-drum-grid style="display:contents"></studio-drum-grid>'
        : '<studio-piano-roll style="display:contents"></studio-piano-roll>') + '</div><studio-dock-mix></studio-dock-mix>');
  if (dr) {
    // transportUI marks the playing step again.
    delete $("drumgrid").dataset.step;
    return;
  }
  $("roll").scrollTop = autoScroll();
  transportUI();
}
function pickOnly(i) {
  editorSelection.select(current(), i);
}
function togglePad(n, s, i, shift) {
  if (!guard()) return;
  if (i < 0) {
    pickOnly(current().notes.length);
    noteClick(n, rollA + s, -1);
  } else if (shift) {
    pickOnly(i);
    audition(n).catch(fail);
    refreshViewport();
  } else {
    pickOnly(i);
    editPick();
  }
}
function setForce(v) {
  editorSettings.velocity = Math.round(num(v, 1, 127));
  let a = selection();
  if (a.length && guard())
    commitNotes(tr("Сила нот"), () =>
      a.forEach((i) => (current().notes[i].v = editorSettings.velocity / 127)),
    );
}
function setLength(v) {
  editorSettings.duration = num(v, 0.125, 256);
  let a = selection();
  if (a.length && guard())
    commitNotes(tr("Тривалість"), () =>
      a.forEach((i) => {
        let n = current().notes[i];
        n.d = Math.min(editorSettings.duration, bars(documentStore.project) * 16 - n.s);
      }),
    );
}
function quantize() {
  if (!guard()) return;
  let a = selection(),
    group = current().notes.filter((n, i) =>
      a.length ? editorSelection.picked.has(i) : n.s >= rollA && n.s < rollB,
    );
  if (!group.length) return notify(tr("У цих тактах немає нот"));
  commitNotes(tr("Квантизація"), () =>
    group.forEach((n) => {
      n.s = clamp(Math.round(n.s / gridSettings.snap) * gridSettings.snap, 0, bars(documentStore.project) * 16 - gridSettings.snap);
      n.d = Math.min(n.d, bars(documentStore.project) * 16 - n.s);
    }),
  );
}
function editPick(mode, ds = 0, dn = 0) {
  let a = selection(),
    t = current(),
    g = a.map((i) => t.notes[i]);
  if (!g.length || !guard()) return;
  if (mode === "copy")
    ds = Math.max(...g.map((n) => n.s + n.d)) - Math.min(...g.map((n) => n.s));
  if (
    g.some(
      (n) =>
        n.s + ds < 0 ||
        n.s + ds + n.d > bars(documentStore.project) * 16 + 0.00001 ||
        n.n + dn < 0 ||
        n.n + dn > 127,
    )
  )
    return notify(tr("За межами проєкту"));
  commitNotes(
    mode === "copy"
      ? tr("Подвоєно ноти")
      : mode
        ? tr("Переміщено ноти")
        : tr("Видалено ноти"),
    () => {
      if (!mode) {
        t.notes = t.notes.filter((n, i) => !editorSelection.picked.has(i));
        resetPick();
        return;
      }
      if (mode === "copy") {
        resetPick();
        g = g.map((n) => {
          let m = copy(n);
          editorSelection.select(t, t.notes.push(m) - 1, true);
          return m;
        });
      }
      g.forEach((n) => {
        n.s += ds;
        n.n += dn;
      });
    },
  );
}
// Ends the drag in the roll. The roll stays in the page, so the drawn notes get their own look back.
let endRoll = null;
function startRoll(host, e) {
  const drawn = new Map();
  host.setPointerCapture(e.pointerId);
  endRoll = () => {
    endRoll = host.onpointermove = host.onpointerup = host.onpointercancel = null;
    for (const [note, css] of drawn) note.style.cssText = css;
  };
  return drawn;
}
function rollDown(e, vel = false) {
  if (!guard()) return;
  endRoll?.();
  let host = e.currentTarget,
    el = e.target.closest("[data-index]"),
    r = host.getBoundingClientRect(),
    stride = r.width / (rollB - rollA),
    t = current();
  if (!el) {
    if (vel || !e.target.dataset.pitch || e.button !== 0) return;
    let s = clamp(
        Math.floor((e.clientX - r.left) / stride / gridSettings.snap) * gridSettings.snap + rollA,
        rollA,
        rollB - gridSettings.snap,
      ),
      n = +e.target.dataset.pitch;
    startRoll(host, e);
    host.onpointerup = (a) => {
      endRoll();
      if (Math.hypot(a.clientX - e.clientX, a.clientY - e.clientY) < 6) {
        pickOnly(t.notes.length);
        noteClick(n, s, -1);
      }
    };
    host.onpointercancel = endRoll;
    return;
  }
  e.preventDefault();
  let i = +el.dataset.index;
  if (e.shiftKey && editorSelection.picked.has(i)) {
    editorSelection.deselect(i);
    refreshViewport();
    return;
  }
  editorSelection.select(t, i, e.shiftKey || editorSelection.picked.has(i));
  if (e.button === 2) {
    editPick();
    return;
  }
  let resize = e.target.tagName === "I",
    items = selection().map((j) => [j, t.notes[j]]),
    delta = null;
  const drawn = startRoll(host, e);
  host.onpointermove = (a) => {
    if (Math.hypot(a.clientX - e.clientX, a.clientY - e.clientY) < 3 && !delta)
      return;
    let ds = Math.round((a.clientX - e.clientX) / stride / gridSettings.snap) * gridSettings.snap,
      dn = -Math.round((a.clientY - e.clientY) / noteH),
      v = clamp((r.bottom - a.clientY) / r.height / 0.88, 1 / 127, 1);
    delta = items.map(([j, n]) => {
      let obj = vel
        ? { v }
        : resize
          ? { d: clamp(n.d + ds, 0.125, bars(documentStore.project) * 16 - n.s) }
          : {
              s: clamp(n.s + ds, 0, bars(documentStore.project) * 16 - n.d),
              n: clamp(n.n + dn, 0, 127),
            };
      let m = host.querySelector('[data-index="' + j + '"]');
      if (m) {
        if (!drawn.has(m)) drawn.set(m, m.style.cssText);
        if (vel) m.style.height = v * 88 + "%";
        else if (resize) m.style.width = stride * obj.d + "px";
        else
          m.style.transform = `translate(${(obj.s - n.s) * stride}px,${(n.n - obj.n) * noteH}px)`;
      }
      return [n, obj];
    });
  };
  host.onpointerup = () => {
    endRoll();
    if (delta)
      commitNotes(
        vel ? tr("Сила нот") : resize ? tr("Тривалість") : tr("Переміщення"),
        () => delta.forEach(([n, obj]) => Object.assign(n, obj)),
      );
    else {
      if (!e.shiftKey) pickOnly(i);
      refreshViewport();
    }
    if (!playing && !vel) audition(t.notes[i].n).catch(fail);
  };
  host.onpointercancel = () => refreshViewport();
}
document.addEventListener("keydown", (e) => {
  const slider = e.target.type === "range"; // It keeps the focus after it was moved. Only the arrows are its own.
  if (!documentStore.project || !documentStore.active || editorNavigation.tab === "projects" || $("modal").open || (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !slider))
    return;
  let ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === "KeyS") {
    e.preventDefault();
    download(documentStore.project.name + ".json", projectFile(documentStore.project), "application/json");
  }
  if (e.key === "Escape") {
    if (viewport.mobileOpen) producerToggle();
    else if (editorNavigation.panelState !== "both") setPanel(editorNavigation.panelState);
  }
  if (editorNavigation.tab !== "studio" || editorNavigation.pane !== "notes" || !selection().length) return;
  let moves = {
    ArrowLeft: [-gridSettings.snap, 0],
    ArrowRight: [gridSettings.snap, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  if (e.key in moves && !slider) {
    e.preventDefault();
    editPick("move", ...moves[e.key]);
  } else if (ctrl && e.code === "KeyD") {
    e.preventDefault();
    editPick("copy");
  } else if (["Delete", "Backspace"].includes(e.key)) {
    e.preventDefault();
    editPick();
  }
});

function noteSettings() {
  let n = current().notes[editorSelection.note];
  if (!n || !guard()) return;
  modal(tr("Нота · ") + pitch(n.n), '<studio-note-settings style="display:contents"></studio-note-settings>');
}
function applyNote() {
  let n = current().notes[editorSelection.note];
  if (!n || !guard()) return;
  let s = num($("ps").value, 0, bars(documentStore.project) * 16 - 0.125, n.s),
    d = num($("pd").value, 0.125, bars(documentStore.project) * 16 - s, n.d);
  let vals = {
    s,
    d,
    n: +$("pp").value,
    v: num($("pv").value, 1, 127, 90) / 127,
  };
  $("modal").close();
  commitNotes(tr("Параметри ноти"), () => {
    Object.assign(n, vals);
    editorNavigation.bar = Math.floor(s / 16);
    playbackState.cursor = editorNavigation.bar * 16;
    viewport.scrollToBar = true;
  });
  if ($("roll")) {
    $("roll").scrollTop = (127 - n.n) * noteH - $("roll").clientHeight / 2;
    $("roll").scrollLeft =
      ((s - rollA) / (rollB - rollA)) * $("field").clientWidth -
      $("roll").clientWidth / 2;
  }
}

// A live drag or quantize can change note times without replacing the array.
function commitNotes(label, fn) {
  const running =
    playing &&
    live?.x === documentStore.project &&
    live.cycle !== null &&
    rec?.state !== "recording";
  if (running) live.invalidateNotes(current().notes);
  commit(label, fn, running);
  if (running) {
    for (const id of idsOf(current()))
      if (!cache[id])
        decode(id)
          .then((b) => (cache[id] = b))
          .catch(fail);
    refreshProject();
  }
}

export { applyNote, autoScroll, commitNotes, drawRoll, editPick, editor, holdKey, lightNotes, noteH, noteSettings,
  pickOnly, quantize, resetPick, rollA, rollB, rollDown, selection, setForce, setLength, showPane,
  togglePad, visibleBarCount };
