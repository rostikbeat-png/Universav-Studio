import { localDesk } from './account.js';
import { beginNote, context, endNote, live, play, playing, stop } from './audio.js';
import { midiRegions } from './desk.js';
import { tr } from './i18n.js';
import { commit, rec } from './io.js';
import { livePlay } from './live-play.js';
import { $, colors } from './music.js';
import { PAD_BARS, bars, handPads, heardAt, mergeTake, padPitches, padTake, takeNote, takeRegions, unit } from './offline-core.ts';
import { drawIn } from './stage.js';
import { documentStore, editorNavigation, editorSelection } from './state.js';
import { heardOption, tryOn } from './trial.js';
import { fail, notify } from './ui.js';
import { notifyViews } from './view-store.js';

// Six pads over the timeline of an empty project. The first touch starts a loop with a click in its first pass. A note
// sounds at once, comes back with the loop and waits here: only "Keep it" writes it into the tracks.
const FORCE = .85, now = () => performance.now() / 1000;
const played = Object.fromEntries(handPads.map(({ id }) => [id, []]));
// `first` is the moment of the touch that started the loop, `time` the clock of the loop when it is heard.
const loop = { project: null, hidden: null, first: null, time: null, turn: 0 };
const voices = new Map();
// Notes that were let go before the loop was heard.
let early = [];

const count = () => handPads.reduce((sum, { id }) => sum + played[id].length, 0);
const length = () => Math.min(PAD_BARS, bars(documentStore.project));
const laneOf = ({ kind }) => documentStore.project.tracks.findIndex(t => t.kind === kind && t.inst !== 'audio' && !t.lock);
function forget() {
  for (const { id } of handPads) played[id].length = 0;
  loop.turn = 0;
}
function shown() {
  const { project, active } = documentStore;
  if (!active || localDesk?.readOnly()) return false;
  if (loop.project !== project.id) { loop.project = project.id; forget(); }
  return count() > 0 || loop.hidden !== project.id && !project.tracks.some(t => t.notes.length);
}
function view() {
  if (!shown()) return null;
  return { bars: length(), count: count(), heard: heardOption(loop) === 0, pads: handPads.map(pad => ({ id: pad.id, color: colors[pad.kind],
    ready: laneOf(pad) >= 0, on: voices.has(pad.id), notes: played[pad.id].map(({ s, d }) => ({ s, d })) })) };
}

async function start(touched) {
  const { project } = documentStore, end = length() * 16;
  // What was played before is heard from the first pass on.
  for (const { id } of handPads) for (const note of played[id]) note.lap = -1;
  const going = play(project, 0, end, 0, true, 0, true);
  loop.first = touched;
  early = [];
  await going;
  // Stopped or started again while the sounds were loading.
  if (loop.first !== touched || !playing || live?.x !== project) return;
  loop.time = { base: heardAt(context(), live.when + live.bus.delay), step: unit(project), from: 0, end, cycle: 0, grid: 1, swing: project.swing };
  live.takes = handPads.map(pad => ({ track: laneOf(pad), notes: played[pad.id] })).filter(({ track }) => track >= 0);
  for (const voice of early.splice(0)) write(voice);
  tryOn({ x: project, options: loop, index: 0, track: -1, start: 0, phrase: length() });
}
function write({ pad, pitches, from, to }) {
  // The touch that started the loop is its first beat, those before the loop was heard keep their distance to it.
  const { time } = loop, late = from < time.base ? time.base - loop.first : 0;
  for (const n of pitches) {
    const note = takeNote({ n, v: FORCE, start: from + late, end: Math.max(to, from + .01) + late }, time);
    if (note) padTake(played[pad.id], note, pad.drum, time.end);
  }
}
function press(id, touched = now()) {
  const pad = handPads.find(p => p.id === id), { project } = documentStore, track = laneOf(pad);
  if (!shown() || track < 0 || rec?.state === 'recording') return;
  release(id, touched);
  if (loop.first === null) start(touched).catch(fail);
  const { time } = loop, step = time ? Math.max(0, (touched - time.base) / time.step) % time.end : 0;
  // A touch just before the bar belongs to it.
  const pitches = padPitches(id, project, Math.floor((step + .5) / 16) % length(), id === 'melody' ? loop.turn++ : 0);
  const key = ['pads', project.id, documentStore.revision, track].join();
  voices.set(id, { pad, pitches, from: touched, sounds: pitches.map(n => beginNote(project, track, n, FORCE, key)) });
  notifyViews();
}
function release(id, time = now()) {
  const voice = voices.get(id);
  if (!voice) return;
  voices.delete(id);
  voice.sounds.forEach(endNote);
  voice.to = time;
  if (loop.time) write(voice);
  else early.push(voice);
  notifyViews();
}
// Called by the transport after every stop. What was played stays on the pads.
function stopped() {
  if (loop.first === null) return;
  for (const id of [...voices.keys()]) release(id);
  Object.assign(loop, { first: null, time: null });
  notifyViews();
}
function clear() {
  forget();
  notifyViews();
}
function hide() {
  loop.hidden = documentStore.project.id;
  clear();
  if (loop.first !== null) stop();
}
function keep() {
  if (loop.first !== null) stop();
  const { project } = documentStore, total = count(), end = length() * 16;
  const parts = handPads.map(pad => ({ track: laneOf(pad), notes: played[pad.id] })).filter(({ track, notes }) => track >= 0 && notes.length);
  if (!parts.length) return;
  commit(tr('Зіграно на педах'), () => {
    for (const { track, notes } of parts) {
      const t = project.tracks[track];
      // The clip has all the bars of the loop, also those without a note.
      t.regions = takeRegions(midiRegions(t), project.sections, [{ s: 0 }, { s: end - 1 }]);
      t.notes = mergeTake(t.notes, notes);
    }
    editorSelection.reset(parts[0].track);
  });
  forget();
  for (const track of new Set(parts.map(part => part.track))) drawIn(track, 0, end / 16);
  notify(tr('Записано нот: ') + total);
  notifyViews();
}

// The keys 1 to 6.
const keyOf = e => handPads[/^Digit([1-6])$/.exec(e.code)?.[1] - 1]?.id;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', e => {
    const id = keyOf(e);
    if (!id || e.ctrlKey || e.metaKey || e.altKey || editorNavigation.tab !== 'studio' || $('modal').open || livePlay.typing(e.target) || !shown()) return;
    e.preventDefault();
    if (!e.repeat) press(id, e.timeStamp / 1000);
  });
  window.addEventListener('keyup', e => { if (voices.has(keyOf(e))) release(keyOf(e), e.timeStamp / 1000); });
  window.addEventListener('blur', () => { for (const id of [...voices.keys()]) release(id); });
}

const loadPads = () => { for (const track of new Set(handPads.map(laneOf))) livePlay.prepareTrack(track); };
const handPadsDesk = { clear, hide, keep, prepare: loadPads, press, release, stopped, view };
export { handPadsDesk };
