import { refreshProject, refreshViewport } from './workspace.js';
import { ac, live, stop } from './audio.js';
import { audition, current, guard } from './editor.js';
import { language, tr } from './i18n.js';
import { commit } from './io.js';
import { $, bank, copy, icons, instruments, kit, kitNames, soundName } from './music.js';
import { applyInstrument, beatSounds, containsBar, instrumentOf } from './offline-core.ts';
import { midiRegions } from './desk.js';
import { documentStore, editorNavigation, editorSelection, editorSettings } from './state.js';
import { fail, modal } from './ui.js';

// The dock is the lower editor. It is closed until something is opened in it: a clip, the mixer, effects or lyrics.
const dockOpen = () => editorNavigation.tab === 'studio' && editorNavigation.panelState !== 'top';
const dockPane = () => !dockOpen() ? '' :
  editorNavigation.pane === 'fx' && editorSettings.masterEdit ? 'masterFx' : editorNavigation.pane;

function showDock(pane) {
  editorNavigation.tab = 'studio';
  if (pane) {
    editorSettings.masterEdit = pane === 'masterFx';
    editorNavigation.pane = pane === 'masterFx' ? 'fx' : pane;
  }
  if (editorNavigation.panelState === 'top') editorNavigation.panelState = 'both';
  refreshProject();
}
function closeDock() {
  editorNavigation.panelState = 'top';
  // Notes that nobody sees any more must not react to the arrow keys and Delete.
  editorSelection.clearNotes();
  editorSettings.masterEdit = false;
  refreshProject();
}
const toggleDock = pane => dockPane() === pane ? closeDock() : showDock(pane);

// The place of the selected clip for the head of the dock.
function clipPlace() {
  const track = current(), clip = track.notes[editorSelection.clip];
  if (track.inst === 'audio') return clip && bank[clip.src] ? soundName(bank[clip.src]) : tr('Немає кліпу');
  const region = midiRegions(track).find(r => containsBar(r, editorNavigation.bar));
  return region ? tr('Такти ') + (region.start + 1) + '–' + (region.start + region.bars) : tr('Такт ') + (editorNavigation.bar + 1);
}

// Moves the fader of a playing song while a control is dragged. The project changes once, when the drag ends.
function previewLevel(index, field, value) {
  if (live?.x !== documentStore.project) return;
  const track = documentStore.project.tracks[index], strip = live.bus.strips[index];
  if (track.lock || !strip) return;
  if (field === 'pan') strip.pan.pan.setTargetAtTime(value, ac.currentTime, .01);
  else if (strip.vol.gain.value > 0) strip.vol.gain.setTargetAtTime(value, ac.currentTime, .01);
}

const groups = {
  drums: ['Барабани', 'drums'], percussion: ['Перкусія', 'percussion'],
  bass: ['Бас', 'bass'], melodic: ['Клавіші й мелодія', 'chords'],
};
function instrumentList() {
  const drum = current().inst === 'drum';
  const list = Object.entries(groups).filter(([id]) => drum === (id === 'drums' || id === 'percussion'));
  return {
    current: instrumentOf(current(), list.map(([, [, role]]) => role)),
    groups: list.map(([id, [label, role]]) => ({
      id, label: tr(label),
      items: Object.entries(beatSounds[role]).map(([name, sound]) => ({ id: role + '/' + name, label: sound[language === 'en' ? 'en' : 'uk'] })),
    })),
  };
}
// "Бас 808" says more than the kind of the synthesizer.
function instrumentName(track) {
  const id = track.inst !== 'audio' && instrumentOf(track, track.inst === 'drum' ? ['drums', 'percussion'] : ['bass', 'chords']);
  if (!id) return '';
  const [role, name] = id.split('/');
  return beatSounds[role][name][language === 'en' ? 'en' : 'uk'];
}
function instrumentView() {
  const track = current(), { current: id, groups: list } = instrumentList();
  const group = list.find(g => g.items.some(item => item.id === id)), item = group?.items.find(i => i.id === id);
  let sound = item?.label;
  if (!sound && track.inst === 'sample') sound = instrumentName(track) || soundName(bank[track.sample]);
  if (!sound && track.inst === 'drum') sound = kitNames[documentStore.project.kit];
  return { icon: icons[track.kind], group: group?.label ?? tr(instruments[track.inst]), sound: sound || tr(instruments[track.inst]),
    vol: track.vol, pan: track.pan, panCurve: !!track.curves?.pan?.length, locked: !!track.lock };
}
function openInstruments() {
  if (guard()) modal(tr('Інструмент') + ' · ' + current().name, '<studio-instruments style="display:contents"></studio-instruments>');
}
function withSound(track, id) {
  const [role, name] = id.split('/');
  applyInstrument(track, role, name, kit);
  return track;
}
function previewInstrument(id) {
  stop();
  const track = withSound(copy(current()), id);
  for (const [i, n] of (track.inst === 'drum' ? [36, 42, 38, 42] : id.startsWith('bass') ? [36, 36, 43] : [60, 64, 67, 72]).entries())
    audition(n, track, i * .19).catch(fail);
}
function useSound(id) {
  if (!guard()) return;
  $('modal').close();
  commit(tr('Інструмент'), () => {
    withSound(current(), id);
    if (id.startsWith('drums/')) documentStore.project.kit = beatSounds.drums[id.slice(6)].kit ?? documentStore.project.kit;
  });
  refreshViewport();
}

export { clipPlace, closeDock, dockOpen, dockPane, previewInstrument, instrumentList, instrumentName, instrumentView,
  openInstruments, previewLevel, showDock, toggleDock, useSound };
