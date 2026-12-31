import { refreshViewport } from './workspace.js';
import { cache, clipBuf, context, decode, live, playing, preview, voice } from './audio.js';
import { dbText, resumeRange } from './desktop.js';
import { tr } from './i18n.js';
import { commit } from './io.js';
import { $, bank, fx, instruments, kit, limiter, num, pool, seed, track } from './music.js';
import { bars, copySectionToEnd, moveSectionBack, pick, pitch, rand, secAt, unit } from './offline-core.ts';
import { limits } from './producer.js';
import { commitNotes, pickOnly, resetPick, showPane } from './roll.js';
import { documentStore, editorNavigation, editorSelection, editorSettings } from './state.js';
import { fail, modal, notify, refreshGain } from './ui.js';

const current = () => documentStore.project.tracks[editorSelection.track],
  guard = () => {
    if (current().lock) {
      notify(tr("Спершу зніміть замок доріжки"));
      return false;
    }
    return true;
  };
function addTrack() {
  modal(tr("Нова доріжка"), '<studio-new-track style="display:contents"></studio-new-track>');
}
function newTrack(i, name) {
  if (documentStore.project.tracks.length >= 80) return notify(tr("Досягнуто 80 доріжок"));
  editorNavigation.tab = "studio";
  resetPick();
  editorSettings.masterEdit = false;
  editorSelection.clip = 0;
  $("modal").close();
  commit(tr("Додано доріжку"), () => {
    let t = track(
      i === "audio" ? 7 : i === "drum" ? 0 : 3,
      name || instruments[i],
      i,
    );
    if (i === "drum") {
      t.map = kit(3);
      t.mix = 0.6;
    }
    if (i === "sample") t.sample = pool("Піаніно")[0].id;
    editorSelection.track = documentStore.project.tracks.push(t) - 1;
    editorNavigation.pane = i === "audio" ? "audio" : "notes";
    editorSelection.note = null;
  });
  $("arr").scrollTop = $("arr").scrollHeight;
}
function editSections() {
  modal(tr("Структура композиції"), '<studio-sections style="display:contents"></studio-sections>');
}
function addSection() {
  if (bars(documentStore.project) >= 509) return;
  commit(tr("Нова секція"), () => documentStore.project.sections.push({ id: "v", start: bars(documentStore.project), bars: 4 }));
  editSections();
}
function structureOk() {
  if (documentStore.project.tracks.some((t) => t.lock)) {
    $("err").textContent = tr("Спочатку розблокуйте доріжки");
    return false;
  }
  return true;
}
function moveSection(i) {
  if (!structureOk()) return;
  commit(tr("Переміщення секції"), () => moveSectionBack(documentStore.project, i));
  editSections();
}
function repeatSection(i) {
  if (!structureOk() || bars(documentStore.project) + documentStore.project.sections[i].bars > 512) return;
  commit(tr("Копія секції в кінці"), () => copySectionToEnd(documentStore.project, i));
  editSections();
}
async function audition(n, t = current(), after = 0) {
  let c = context();
  for (let id of [t.map[n], t.sample].filter(Boolean))
    cache[id] = await decode(id);
  voice(
    c,
    t,
    { n, d: 3, v: 0.62, s: 0 },
    c.currentTime + 0.01 + after,
    c.destination,
    unit(documentStore.project),
    documentStore.project,
    [],
  );
}
function noteClick(n, s, i = -1) {
  if (!guard()) return;
  if (i >= 0) {
    pickOnly(i);
    refreshViewport();
    return;
  }
  pickOnly(current().notes.length);
  commitNotes(tr("Додано ") + pitch(n), () =>
    current().notes.push({
      s,
      n,
      d: current().inst === "drum" ? 1 : Math.min(editorSettings.duration, bars(documentStore.project) * 16 - s),
      v: editorSettings.velocity / 127,
    }),
  );
  if (!playing) audition(n).catch(fail);
}
function adjust(i, k, v) {
  let t = i < 0 ? documentStore.project.master : documentStore.project.tracks[i];
  if (t.lock) {
    notify(tr("Доріжку заблоковано"));
    refreshViewport();
    return;
  }
  commit(t.name || tr("Майстер"), () => (t[k] = v), true);
  if (["vol","pan"].includes(k) && $(k+i)) { $(k+i).value = v; $(k+i).title = k === "vol" ? tr("Гучність")+" · "+dbText(v) : tr("Панорама")+" · "+Math.round(v*100)+"%"; }
  refreshGain();
  if (i < 0 && live?.x === documentStore.project) live.bus.master.vol.gain.value = v;
}
const channel = () => (editorSettings.masterEdit ? documentStore.project.master : current());
function fxChange(fn) {
  if (!editorSettings.masterEdit && !guard()) return;
  let run = playing;
  commit(tr("Ланцюг ефектів"), () => fn(channel()));
  if (run) resumeRange();
}
function fxMove(i, k) {
  fxChange((t) => {
    let [a] = t.rack.splice(i, 1);
    if (k) t.rack.splice(i + k, 0, a);
  });
}
function fxPreset(k) {
  fxChange((t) => {
    t.rack = [
      [fx("eq", 2), fx("comp", 0.44), fx("verb", 0.16)],
      [fx("eq", -4), fx("crush", 0.6), fx("chorus", 0.3), fx("drive", 0.14)],
      [fx("phaser", 0.4), fx("delay", 0.28), fx("verb", 0.5)],
    ][k];
    if (editorSettings.masterEdit) t.rack.push(limiter());
  });
}
function fxPanel() {
  showPane('<studio-effects style="display:contents"></studio-effects>');
}
function lyricsPanel() {
  showPane('<studio-lyrics style="display:contents"></studio-lyrics>');
}
function hookIdea() {
  let r = rand(seed()),
    a = pick(
      documentStore.project.dna[0] > 50
        ? [tr("Місто спить"), tr("Сліди на склі"), tr("Темна вода"), tr("Згасли вікна")]
        : [tr("Лови цей ритм"), tr("Сонце в долонях"), tr("Крок за кроком")],
      r,
    ),
    b = pick(
      [tr("ми ще тут"), tr("я не зупинюсь"), tr("час іде по колу"), tr("залиш мені звук")],
      r,
    ),
    z = secAt(documentStore.project, editorNavigation.bar);
  commit(
    tr("Ідея хука"),
    () =>
      (documentStore.project.lyrics[z.start] = (
        (documentStore.project.lyrics[z.start] || "") +
        "\n" +
        a +
        ", " +
        b +
        "\n" +
        (documentStore.project.bpm > 125 ? a + " — " + a.toLowerCase() : b + ", " + b)
      ).trim()),
  );
}
let sliceId = "";
function audioPanel() {
  // The waveform and the slices belong to one clip, so this pane is always new.
  showPane('<studio-audio-panel style="display:contents"></studio-audio-panel>', false);
}
function clipEdit(k, v) {
  if (guard())
    commit(tr("Аудіокліп"), () => {
      let n = current().notes[editorSelection.clip];
      n[k] = v;
      if (k === "d") n.sync = true;
    });
}
function syncClip() {
  if (!guard()) return;
  let n = current().notes[editorSelection.clip],
    e = bank[n.src],
    len = e.bpm ? 16 : +prompt(tr("На скільки тактів розтягнути?"), 1) * 16;
  if (!len) return;
  commit(tr("Синхронізація"), () => {
    n.sync = true;
    n.d = num(len, 0.25, 1024);
    if (e.n != null) n.shift = ((documentStore.project.key - (e.n % 12) + 18) % 12) - 6;
  });
}
async function sliceAudio(count) {
  const host = $("pads"), id = current().notes[editorSelection.clip].src;
  const b = await decode(id);
  if (!host?.isConnected) return;
  sliceId = id;
  const a = b.getChannelData(0);
  editorSettings.slices = [0];
  if (count)
    for (let i = 1; i < count; i++) editorSettings.slices.push((i * b.duration) / count);
  else {
    let last = 0.005;
    for (let i = 0; i < a.length && editorSettings.slices.length < 32; i += 512) {
      let m = 0;
      for (let j = i; j < Math.min(i + 512, a.length); j++)
        m += Math.abs(a[j]) / 512;
      if (
        m > 0.015 &&
        m > last * 2.15 &&
        i / b.sampleRate - editorSettings.slices.at(-1) > 0.105
      )
        editorSettings.slices.push(i / b.sampleRate);
      last = 0.66 * last + 0.34 * m;
    }
  }
  editorSettings.slices.push(b.duration);
  editorSettings.sliceOrder = [];
  pads();
}
function pads() {
  const host = $("pads");
  if (host) host.innerHTML = '<studio-slice-pads style="display:contents"></studio-slice-pads>';
}
async function hitPad(i) {
  editorSettings.sliceOrder.push(i);
  pads();
  preview(
    await clipBuf({ src: sliceId, from: editorSettings.slices[i], to: editorSettings.slices[i + 1] }, documentStore.project),
  );
}
function arrangeSlices() {
  commit(tr("Нарізка"), () => {
    let t = track(7, tr("Нарізка"), "audio"),
      s = editorNavigation.bar * 16;
    for (let i of editorSettings.sliceOrder) {
      let d = (editorSettings.slices[i + 1] - editorSettings.slices[i]) / unit(documentStore.project);
      t.notes.push({
        n: 60,
        v: 0.9,
        s,
        d,
        src: sliceId,
        from: editorSettings.slices[i],
        to: editorSettings.slices[i + 1],
      });
      s += d;
    }
    if (s > 8192) throw Error(tr("Задовга черга"));
    documentStore.project.sections.at(-1).bars += Math.max(0, Math.ceil(s / 16) - bars(documentStore.project));
    editorSelection.track = documentStore.project.tracks.push(t) - 1;
    editorSelection.clip = 0;
  });
}
let clipboardNotes;
function clipTools() {
  modal(tr("Фрагмент · ") + current().name, '<studio-fragment style="display:contents"></studio-fragment>');
}
function copyFragment(range, cut) {
  if (cut && !guard()) return;
  let [a, b] = limits(documentStore.project, range),
    t = current(),
    inside = (n) => n.s >= a && n.s < b;
  let notes = t.notes.filter(inside).map((n) => ({ ...n, s: n.s - a }));
  if (!notes.length) {
    $("err").textContent = tr("У цьому фрагменті немає нот або кліпів");
    return;
  }
  clipboardNotes = { notes, name: t.name, d: b - a, audio: t.inst === "audio" };
  if (cut)
    commit(tr("Вирізати фрагмент"), () => {
      t.notes = t.notes.filter((n) => !inside(n));
      editorSelection.note = null;
    });
  $("modal").close();
  notify(tr("У буфері · ") + notes.length);
}
function pasteFragment() {
  if (!guard()) return;
  let t = current(),
    a = editorNavigation.bar * 16,
    k = clipboardNotes;
  if (k.audio !== (t.inst === "audio") || a + k.d > bars(documentStore.project) * 16) {
    $("err").textContent = tr("Потрібні сумісна доріжка та достатньо тактів");
    return;
  }
  commit(tr("Вставити фрагмент"), () => {
    t.notes = t.notes
      .filter((n) => n.s < a || n.s >= a + k.d)
      .concat(k.notes.map((n) => ({ ...n, s: a + n.s })));
    editorSelection.note = null;
    editorSelection.clip = 0;
  });
  $("modal").close();
}

export { addSection, addTrack, adjust, arrangeSlices, audioPanel, audition, channel, clipEdit,
  clipTools, clipboardNotes, copyFragment, current, editSections, fxChange, fxMove, fxPanel, fxPreset,
  guard, hitPad, hookIdea, lyricsPanel, moveSection, newTrack, noteClick, pads, pasteFragment,
  repeatSection, sliceAudio, syncClip };
