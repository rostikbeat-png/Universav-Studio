import { beginNote, cache, context, decode, endNote, live, play, playing, stop } from './audio.js';
import { midiRegions } from './desk.js';
import { cycleRange } from './desktop.js';
import { tr } from './i18n.js';
import { commit, rec } from './io.js';
import { $ } from './music.js';
import { OCTAVE_KEYS, bars, beatsLeft, clampOctave, createHeldNotes, heardAt, keyPitch, mergeTake, midiEvent, pitch,
  startOctave, takeNote, takeRegions, tapTempo, tapsWith, unit } from './offline-core.ts';
import { holdKey } from './roll.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, gridSettings, playbackState,
  remember, sessionState } from './state.js';
import { fail, notify, tempo } from './ui.js';
import { notifyViews, subscribeView } from './view-store.js';

// Notes played by hand: from the letter keys and from MIDI devices. They sound with the instrument of the
// selected track, and Record writes them into it. Audio takes are in io.js.
const now = () => performance.now() / 1000;
const plays = t => !!t && t.inst !== 'audio';
let keysOn = false, octaveShift = 0, take = null;
const pressed = new Map();

function targetIndex() {
  if (take) return take.index;
  const { tracks } = documentStore.project, armed = tracks.indexOf(sessionState.armedTrack);
  if (plays(tracks[editorSelection.track])) return editorSelection.track;
  return plays(tracks[armed]) ? armed : -1;
}
const held = createHeldNotes({
  start(n, v, time) {
    const project = documentStore.project, index = targetIndex();
    if (index < 0) { notify(tr('Виберіть доріжку з нотами, щоб грати')); return null; }
    // The keys in the dock belong to the selected track.
    const shown = index === editorSelection.track;
    if (shown) holdKey(n, 1);
    return { n, v, time, take, shown, sound: beginNote(project, index, n, v, [project.id, documentStore.revision, index].join()) };
  },
  end(voice, time) {
    if (!voice) return;
    endNote(voice.sound);
    if (voice.shown) holdKey(voice.n, -1);
    if (!voice.take || voice.take !== take) return;
    const note = takeNote({ n: voice.n, v: voice.v, start: voice.time, end: time }, take.time);
    if (note) take.notes.push(note);
  },
});
const silence = source => {
  if (source === undefined || source === 'keys') pressed.clear();
  held.clear(now(), source);
};

// ---- Computer keyboard
const canPlay = () => documentStore.active && editorNavigation.tab === 'studio' && !$('modal').open;
// Letters typed into a field stay letters. A slider or a checkbox does not take any.
const typing = el => !!el?.isContentEditable ||
  !!el?.matches?.('select,textarea,input:not([type=range],[type=checkbox],[type=radio],[type=button])');
const octave = () => {
  const t = documentStore.project?.tracks[targetIndex()];
  return clampOctave((t ? startOctave(t) : 4) + octaveShift);
};
function moveOctave(by) {
  const before = octave();
  octaveShift += by;
  if (octave() === before) octaveShift -= by;
  notifyViews();
}
function keyDown(e) {
  if (!keysOn || e.ctrlKey || e.metaKey || e.altKey || !canPlay() || typing(e.target)) return;
  const step = OCTAVE_KEYS[e.code], n = step ? null : keyPitch(e.code, octave());
  if (!step && n === null) return;
  // Only the keys of the piano are taken. Every other shortcut works as before.
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (step) return moveOctave(step);
  if (pressed.has(e.code)) held.off('keys', pressed.get(e.code), e.timeStamp / 1000);
  pressed.set(e.code, n);
  held.on('keys', n, editorSettings.velocity / 127, e.timeStamp / 1000);
}
function keyUp(e) {
  // The pitch from the time of the press: the octave can have moved since.
  if (!pressed.has(e.code)) return;
  held.off('keys', pressed.get(e.code), e.timeStamp / 1000);
  pressed.delete(e.code);
}
function setKeys(on) {
  keysOn = on;
  silence('keys');
  if (on) prepareTrack();
  notifyViews();
}
// Loads the sounds of the track before the first key, otherwise that note would be late.
function prepareTrack(index = targetIndex()) {
  const t = documentStore.project?.tracks[index];
  if (!plays(t)) return;
  for (const id of [t.inst === 'sample' ? t.sample : null, ...Object.values(t.map)])
    if (id && !cache[id]) decode(id).then(b => (cache[id] = b)).catch(fail);
}
const keysView = () => {
  const index = documentStore.project ? targetIndex() : -1;
  return { on: keysOn, first: pitch(12 * (octave() + 1)), track: index < 0 ? '' : documentStore.project.tracks[index].name };
};

// ---- MIDI devices
const device = { state: 'off', chosen: 'all', access: null };
const midiInputs = () => device.access ? [...device.access.inputs.values()].filter(i => i.state !== 'disconnected') : [];
const midiReady = () => device.state === 'on' && midiInputs().length > 0;
function midiText() {
  if (device.state === 'none') return tr('Цей браузер не працює з MIDI-пристроями. Спробуйте Chrome або Edge.');
  if (device.state === 'refused') return tr('Браузер не дав доступу до MIDI. Дозвольте його в налаштуваннях сайту й натисніть ще раз.');
  if (device.state === 'asking') return tr('Дозвольте доступ до MIDI у вікні браузера.');
  if (device.state === 'on' && !midiInputs().length) return tr('MIDI-пристрій не знайдено. Під’єднайте його, він з’явиться тут.');
  return '';
}
function listenMidi() {
  const inputs = midiInputs();
  for (const input of device.access.inputs.values()) {
    const wanted = inputs.includes(input) && (device.chosen === 'all' || device.chosen === input.id);
    if (!wanted) silence('midi ' + input.id);
    input.onmidimessage = wanted ? receiveMidi : null;
  }
  // The unplugged device is not in the list any more, but its notes can still sound.
  for (const id of device.known ?? []) if (!inputs.some(i => i.id === id)) silence('midi ' + id);
  device.known = inputs.map(i => i.id);
  if (device.chosen !== 'all' && !inputs.some(i => i.id === device.chosen)) { device.chosen = 'all'; listenMidi(); }
}
function receiveMidi(e) {
  const event = midiEvent(e.data), source = 'midi ' + e.target.id, time = (e.timeStamp || performance.now()) / 1000;
  if (event?.type === 'on') { if (canPlay()) held.on(source, event.n, event.v, time); }
  else if (event?.type === 'off') held.off(source, event.n, time);
  else if (event?.type === 'pedal') held.pedal(source, event.down, time);
  else if (event) silence(source);
}
async function connectMidi() {
  if (device.state === 'asking') return;
  if (!navigator.requestMIDIAccess) device.state = 'none';
  else {
    device.state = 'asking';
    notifyViews();
    try {
      device.access = await navigator.requestMIDIAccess({ sysex: false });
      device.access.onstatechange = () => { if (device.state === 'on') listenMidi(); notifyViews(); };
      device.state = 'on';
      device.chosen = 'all';
      listenMidi();
      prepareTrack();
    } catch { device.state = 'refused'; }
  }
  if (midiText()) notify(midiText());
  notifyViews();
}
function chooseMidi(id) {
  if (id === 'off') {
    for (const input of device.access?.inputs.values() ?? []) { input.onmidimessage = null; silence('midi ' + input.id); }
    device.state = 'off';
  } else {
    device.chosen = id;
    listenMidi();
  }
  notifyViews();
}
const midiView = () => ({ state: device.state, chosen: device.chosen, text: midiText(),
  inputs: device.state === 'on' ? midiInputs().map(({ id, name }) => ({ id, name: name || id })) : [] });

// ---- Recording of notes
// The track that Record writes notes to. Null: it records audio as always.
function noteTarget() {
  const { tracks } = documentStore.project, armed = sessionState.armedTrack;
  if (tracks.includes(armed)) return plays(armed) ? armed : null;
  const t = tracks[editorSelection.track];
  return plays(t) && (keysOn || midiReady()) ? t : null;
}
async function recordNotes(track) {
  if (track.lock) return notify(tr('Доріжку заблоковано'));
  const project = documentStore.project, index = project.tracks.indexOf(track), loop = playbackState.loop;
  if (!keysOn && !midiReady()) {
    setKeys(true);
    notify(tr('Клавіші A–] комп’ютера тепер грають ноти'));
  }
  const [first, end] = loop ? cycleRange() : [0, bars(project) * 16], bar = editorNavigation.bar * 16;
  const from = bar >= first && bar < end ? bar : first, beats = 4 * playbackState.countIn;
  silence();
  await play(project, from, end, loop ? first : null, false, beats * 4);
  // Stopped while the sounds were loading.
  if (!playing || live?.x !== project) return;
  const step = unit(project), base = heardAt(context(), live.when + live.bus.delay);
  take = { project, id: project.id, index, notes: [], recorder: { state: 'recording', notes: true, stop: finishTake },
    time: { base, step, from, end, cycle: loop ? first : null, grid: playbackState.noteGrid ? gridSettings.snap : 0, swing: project.swing } };
  live.takes = [{ track: index, notes: take.notes }];
  countDown(base, step, beats);
  return take.recorder;
}
// Every way to stop the transport ends the take and saves it as one undo step.
function finishTake() {
  if (!take) return;
  silence();
  const done = take, project = documentStore.project;
  take = null;
  done.recorder.state = 'inactive';
  if (playing) stop();
  const t = project.tracks[done.index];
  if (!documentStore.active || project !== done.project && project.id !== done.id || !plays(t)) return;
  if (!done.notes.length) return notify(tr('Жодної ноти не записано'));
  commit(tr('Запис нот'), () => {
    t.regions = takeRegions(midiRegions(t), project.sections, done.notes);
    t.notes = mergeTake(t.notes, done.notes);
    editorSelection.reset(done.index);
    editorNavigation.pane = 'notes';
  });
  notify(tr('Записано нот: ') + done.notes.length);
}
// Called by the transport after every stop.
function transportStopped() {
  hideCountDown();
  finishTake();
}

// ---- Count-in
let counting = null;
function hideCountDown() {
  clearInterval(counting?.timer);
  counting?.box.remove();
  counting = null;
}
// `base` is the moment when the first beat of the take is heard.
function countDown(base, step, beats) {
  hideCountDown();
  if (!beats) return;
  const box = document.createElement('div'), label = document.createElement('small'), number = document.createElement('b');
  box.className = 'lp-count';
  box.setAttribute('role', 'status');
  label.textContent = tr('Запис почнеться за');
  box.append(label, number);
  document.body.append(box);
  const paint = () => {
    const left = beatsLeft(base, step, beats, now());
    if (!left) hideCountDown();
    else if (number.textContent !== String(left)) number.textContent = left;
  };
  counting = { box, timer: setInterval(paint, 25) };
  paint();
}

// ---- Metronome
let taps = [], tapTimer;
const clickView = () => ({ ...playbackState.click, countIn: playbackState.countIn, grid: playbackState.noteGrid,
  step: gridSettings.snap, tapped: tapTempo(taps), bpm: +documentStore.project.bpm.toFixed(2) });
function setClick(change) {
  Object.assign(playbackState.click, change);
  remember('clickVolume', playbackState.click.volume);
  remember('clickAccent', playbackState.click.accent);
  notifyViews();
}
function setCountIn(count) {
  playbackState.countIn = count;
  remember('countIn', count);
  notifyViews();
}
function setNoteGrid(on) {
  playbackState.noteGrid = on;
  remember('noteGrid', on);
  notifyViews();
}
// The tempo changes once, after the last tap: one undo step.
function tapBeat(time) {
  if (rec?.state === 'recording') return notify(tr('Завершіть запис'));
  taps = tapsWith(taps, time);
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => {
    const bpm = tapTempo(taps);
    taps = [];
    if (bpm && documentStore.active && rec?.state !== 'recording' && bpm !== documentStore.project.bpm) tempo(bpm);
    notifyViews();
  }, 1200);
  notifyViews();
}

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', keyDown, true);
  window.addEventListener('keyup', keyUp, true);
  // The browser does not report a key that is released elsewhere.
  window.addEventListener('blur', () => silence('keys'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence('keys'); });
  let shown = '';
  subscribeView(() => {
    if (!documentStore.project) return;
    const place = [documentStore.project.id, editorSelection.track, editorNavigation.tab].join();
    if (place === shown) return;
    shown = place;
    if (take) return;
    silence();
    if (keysOn || midiReady()) prepareTrack();
  });
}

const livePlay = { keysView, setKeys, moveOctave, midiView, connectMidi, chooseMidi, clickView, setClick,
  setCountIn, setNoteGrid, tapBeat, noteTarget, recordNotes, transportStopped, countDown, prepareTrack, typing,
  sounding: () => held.size };

export { livePlay };
