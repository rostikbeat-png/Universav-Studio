import { audioControls } from './audio.js';
import { vocalTool } from '../analysis.js';
import { clipBuf, preview } from '../audio.js';
import { setPanel, smallScreen, trackOptions } from '../desktop.js';
import { clipPlace, closeDock, previewInstrument, instrumentList, instrumentView, openInstruments, previewLevel,
  showDock, toggleDock, useSound } from '../dock.js';
import { adjust, arrangeSlices, audition, channel, clipEdit, current, fxChange, fxMove, fxPreset, guard,
  hitPad, hookIdea, pads, sliceAudio, syncClip } from '../editor.js';
import { tr } from '../i18n.js';
import { commit, latency, rec } from '../io.js';
import { limiterCompare } from '../limiter-compare.js';
import { $, bank, colors, copy, fxnames, icons, instruments, kit, kitNames, limiter, num, pool,
  range, sectionLabel, soundName, ton, uid, uniq, waveforms } from '../music.js';
import { bars, effectNumbers, isMoving, newEffect, pitch, scale, secAt, sourceTrack } from '../offline-core.ts';
import { applyNote, commitNotes, drawRoll, editPick, editor, noteH, noteSettings, quantize, rollA,
  rollB, rollDown, selection, setForce, setLength, togglePad, visibleBarCount } from '../roll.js';
import { layerMenu, processLayers } from '../separate.js';
import { vstPanel } from '../session.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, gridSettings } from '../state.js';
import { fail, focusTrack, goBar } from '../ui.js';

const gridView = () => ({
  notes:current().notes, picked:editorSelection.picked, pitches:range(128).map(k => pitch(k)), start:rollA,
});

const editorControls = {
  rollView: () => ({
    ...gridView(),
    fingerprint:[documentStore.project.id, editorSelection.track, rollA, rollB].join('-'), end:rollB, height:noteH,
    small:smallScreen(), tone:ton(documentStore.project), key:documentStore.project.key, scale:scale[documentStore.project.mode],
  }),
  drumView: () => ({
    ...gridView(),
    mapped:Object.keys(current().map).map(Number), colors,
  }),
  audition: n => audition(n).catch(fail),
  rollDown: (event, velocity) => rollDown(event, velocity),
  togglePad: (pitch, step, index, shift) => togglePad(pitch, step, index, shift),
  noteToolsView() {
    const picked = selection().length, focus = current().notes[editorSelection.note];
    return {
      drum:current().inst === 'drum', from:rollA / 16, to:rollB / 16, end:bars(documentStore.project),
      count:visibleBarCount(), small:smallScreen(), snap: gridSettings.snap, swing:documentStore.project.swing,
      label:focus ? pitch(focus.n) : '', picked,
      force:focus ? Math.round(focus.v * 127) : editorSettings.velocity, length:focus?.d || editorSettings.duration,
    };
  },
  rollSpan(value) { gridSettings.spanBars = value; drawRoll(); },
  rollSnap(value) { gridSettings.snap = value; },
  quantize: () => quantize(),
  setSwing: value => commitNotes(tr('Свінг'), () => documentStore.project.swing = value),
  setForce: value => setForce(value),
  setLength: value => setLength(value),
  noteSettings: () => noteSettings(),
  noteSettingsView: () => ({
    note:current().notes[editorSelection.note], pitches:range(128).map(k => pitch(k)), end:bars(documentStore.project) * 16,
  }),
  applyNote: () => applyNote(),
  editNotes(mode, close) {
    if (close) $('modal').close();
    editPick(mode === 'copy' ? 'copy' : undefined);
  },
  audioView() {
    const t = current(), n = t.notes[editorSelection.clip], clip = bank[n?.src] ? n : null;
    return {
      recording:rec?.state === 'recording', latency, index:editorSelection.clip, clip, takes:t.takes.length,
      clips:clip ? t.notes.map(a => soundName(bank[a.src]) + tr(" · такт ") + (1 + Math.floor(a.s / 16))) : [],
      fadeIn:num(n?.fadeIn, 0, 30, .003), fadeOut:num(n?.fadeOut, 0, 30, .006),
    };
  },
  selectClip: index => focusTrack(editorSelection.track, Math.floor(current().notes[index].s / 16), index),
  layerMenu: () => layerMenu(),
  processLayers: (mode, progress) => processLayers(mode, progress).catch(fail),
  previewClip: () => clipBuf(current().notes[editorSelection.clip], documentStore.project).then(preview).catch(fail),
  clipEdit(key, value) {
    if (key === 's') value = num(value, 0, bars(documentStore.project)*16-1);
    if (key === 'd') value = num(value, .1, 1024);
    clipEdit(key, value);
  },
  syncClip: () => syncClip(),
  removeClip() {
    if (guard()) commit(tr('Кліп'), () => {
      current().notes.splice(editorSelection.clip, 1);
      editorSelection.clip = 0;
    });
  },
  selectTake(index) {
    if (guard()) commit(tr('Вибір дубля'), () => current().notes[editorSelection.clip] = copy(current().takes[index]));
  },
  vocalTool: correct => vocalTool(correct).catch(fail),
  sliceAudio: count => sliceAudio(count).catch(fail),
  slicesView: () => ({ count:editorSettings.slices.length - 1, order:editorSettings.sliceOrder }),
  hitPad: index => hitPad(index).catch(fail),
  splitAt(time) {
    if (time > 0 && time < editorSettings.slices.at(-1)) {
      editorSettings.slices = uniq([...editorSettings.slices, time]).sort((a,b) => a-b);
      editorSettings.sliceOrder = [];
      pads();
    }
  },
  clearSlices() { editorSettings.sliceOrder = []; pads(); },
  arrangeSlices: () => arrangeSlices(),
  effectsView() {
    const t = current(), z = secAt(documentStore.project, editorNavigation.bar);
    return {
      track:editorSettings.masterEdit ? null : t, name:t.name, section:sectionLabel(z), start:z.start,
      rack:channel().rack, names:fxnames, kitNames, waveforms,
      instruments:t.kind === 0 || t.kind === 5 ? { drum:instruments.drum }
        : { synth:instruments.synth, fm:instruments.fm, sample:instruments.sample },
      sampleName:t.inst === 'sample' ? soundName(bank[t.sample]) : '',
      channel:editorSettings.masterEdit ? -1 : editorSelection.track,
      moving:channel().rack.map(isMoving),
      sources:documentStore.project.tracks.map(({ name }, index) => ({ name, index })).filter(x => editorSettings.masterEdit || x.index !== editorSelection.track),
      sourceOf:channel().rack.map(f => sourceTrack(documentStore.project, f)),
    };
  },
  fxChannel(master) { editorSettings.masterEdit = master; editor(); },
  fxPreset: index => fxPreset(index),
  setInstrument(key, value) {
    fxChange(t => {
      t[key] = value;
      if (t.inst === 'sample') t.sample ??= pool('Піаніно')[0].id;
    });
  },
  chooseKit(index) {
    fxChange(t => {
      t.map = kit(index);
      t.mix = [.24,.34,.65,.94,.67,.32][index];
      documentStore.project.kit = index;
    });
  },
  renameTrack() {
    if (!guard()) return;
    const name = prompt(tr('Назва'), current().name);
    if (name) commit(tr('Назва доріжки'), () => current().name = name.slice(0,60));
  },
  instrumentParam: (key, value) => fxChange(t => t[key] = value),
  sectionVolume: (start, value) => fxChange(t => t.auto[start] = value),
  toggleEffect: index => fxChange(t => t.rack[index].on = !t.rack[index].on),
  moveEffect: (index, direction) => fxMove(index, direction),
  effectValue(index, value, band) {
    fxChange(t => {
      const effect = t.rack[index];
      if (band === undefined) effect.v = value;
      else {
        effect.gains ??= Array(8).fill(0);
        effect.gains[band] = value;
      }
    });
  },
  addEffect(id) {
    if (Object.hasOwn(fxnames, id))
      fxChange(t => t.rack.push(id === 'limit' ? limiter() : newEffect(id)));
  },
  effectNumber(index, name, value) {
    fxChange(t => {
      const f = t.rack[index], n = effectNumbers[f.id]?.[name];
      if (n) f.set = { ...f.set, [name]:Math.max(n.min, Math.min(n.max, value)) };
    });
  },
  // The sidechain keeps a link to the track, not its number, see tidyLinks().
  effectSource(index, source) {
    fxChange(t => {
      const f = t.rack[index], from = documentStore.project.tracks[source];
      if (f.id !== 'duck' || from === t) return;
      if (from) f.source = from.link ??= uid(); else delete f.source;
    });
  },
  limiterView: () => limiterCompare.view(),
  listenLimiter: key => limiterCompare.listen(key),
  stopLimiter: () => limiterCompare.stop(),
  chooseLimiter: smooth => limiterCompare.choose(smooth),
  compareLimiter: index => limiterCompare.open(index),
  showVst: () => vstPanel(editorSelection.track),
  editorView() {
    const { inst, name, vol } = current();
    return { pane: editorNavigation.pane, name, inst, volume:vol, place:clipPlace(), expanded:editorNavigation.panelState === 'bottom',
      master:editorNavigation.pane === 'fx' && editorSettings.masterEdit };
  },
  openPane(key) {
    if (key !== 'fx') editorSettings.masterEdit = false;
    editorNavigation.pane = key;
    editor();
    document.querySelector('studio-rail')?.refresh();
  },
  openEditor: () => showDock(),
  closeEditor: () => closeDock(),
  toggleDock: pane => toggleDock(pane),
  saveTrackMidi: () => audioControls.midi(editorSelection.track),
  trackLevel: (field, value) => adjust(editorSelection.track, field, value),
  previewLevel: (field, value) => previewLevel(editorSelection.track, field, value),
  instrumentView: () => instrumentView(),
  instrumentList: () => instrumentList(),
  openInstruments: () => openInstruments(),
  previewInstrument: id => previewInstrument(id),
  useSound: id => useSound(id),
  trackOptions: () => trackOptions(),
  expandEditor: () => setPanel('bottom'),
  lyricsView() {
    const start = secAt(documentStore.project, editorNavigation.bar).start;
    return {
      start, words:documentStore.project.lyrics[start] ?? "",
      sections:documentStore.project.sections.map(s => ({start:s.start, label:sectionLabel(s) + " · " + (s.start + 1)})),
    };
  },
  editorBar: index => goBar(index),
  hookIdea: () => hookIdea(),
};

export { editorControls };
