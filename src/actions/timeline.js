import { refreshSelection, refreshViewport } from '../workspace.js';
import { clipBuf } from '../audio.js';
import { editRegion, emptyRegion, insertSound, midiRegions, regionTools } from '../desk.js';
import { previewLevel } from '../dock.js';
import { fitTimeline, layoutPanels, markers, moveTimelineClip, removeTrack, resizeLanes, sendClip, setCycle, splitter, timelineLane, timerLabel, trackOptions, zoomTime } from '../desktop.js';
import { adjust, clipTools, current, editSections } from '../editor.js';
import { rec } from '../io.js';
import { mixPanel } from '../mixing.js';
import { $, bank, sectionLabel } from '../music.js';
import { bars, clipFades, containsBar, projectSecs, secAt, unit } from '../offline-core.ts';
import { resetPick } from '../roll.js';
import { clipAction, customCycle, cycleDialog, journal } from '../session.js';
import { sharing } from '../sharing.js';
import { timelineDrawn } from '../stage.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, homeState, layoutState,
  playbackState, sessionState, viewport } from '../state.js';
import { ghostView } from '../trial.js';
import { clipPicture, fail, focusTrack } from '../ui.js';

const timelineControls = {
  splitter: event => splitter(event),
  resetSplit() { layoutState.split = .55; layoutPanels(); },
  moveClip: (event, i, j) => moveTimelineClip(event, i, j),
  clipAction: (i, j, at) => clipAction(i, j, at),
  dropSound(index, at, id) {
    const track = documentStore.project.tracks[index];
    if (!Object.hasOwn(bank, id) || track.lock) return;
    focusTrack(index, at);
    insertSound(id, track.inst !== 'audio');
  },
  // The picture of an audio clip that is `pixels` wide on the screen. Null when its sound is missing.
  async timelineWave(note, index, pixels) {
    const x = documentStore.project, cross = clipFades(x.tracks[index]?.notes ?? [])?.get(note);
    try { return clipPicture(await clipBuf(note, x), note, cross, unit(x), pixels); }
    catch { return null; }
  },
  timelineTracks: () => ({
    lanes:documentStore.project.tracks.map(timelineLane), zoom: viewport.zoom, mode:homeState.clipMode, total:bars(documentStore.project), curve:layoutState.curve, bar: editorNavigation.bar, clipIndex:editorSelection.clip, recording:rec?.state === 'recording',
    ghost:ghostView(),
  }),
  timelineDrawn,
  focusLane: (index, at, clip) => focusTrack(index, at, clip),
  // A click on a clip opens it in the dock.
  openClip(index, at, clip) {
    const audio = documentStore.project.tracks[index].inst === 'audio';
    if (!['notes', 'audio', 'fx'].includes(editorNavigation.pane) || editorSettings.masterEdit) editorNavigation.pane = audio ? 'audio' : 'notes';
    if (editorNavigation.panelState === 'top') editorNavigation.panelState = 'both';
    focusTrack(index, at, clip);
  },
  // The curve of the selected track, under its clips.
  toggleCurve() { layoutState.curve = layoutState.curve ? '' : 'vol'; refreshViewport(); },
  showCurve(param) { layoutState.curve = param; refreshViewport(); },
  previewLane: (index, field, value) => previewLevel(index, field, value),
  removeLane: index => removeTrack(index),
  clipToProducer() {
    const t = current(), clip = t.notes[editorSelection.clip];
    const region = t.inst === 'audio' ? { start:Math.floor(clip.s / 16), bars:Math.max(1, Math.ceil(clip.d / 16)) }
      : midiRegions(t).find(r => containsBar(r, editorNavigation.bar));
    if (region) sendClip(editorSelection.track, region.start + 1, Math.min(bars(documentStore.project), region.start + region.bars));
  },
  laneOptions: index => trackOptions(index),
  laneEffects(index, resetClip) {
    editorSelection.track = index;
    if (resetClip) editorSelection.clip = 0;
    editorSettings.masterEdit = false;
    resetPick();
    editorNavigation.pane = 'fx';
    if (editorNavigation.panelState === 'top') editorNavigation.panelState = 'both';
    refreshSelection();
  },
  adjustLane(index, field, value) {
    adjust(index, field, value);
    if ($('mix')) mixPanel();
  },
  armLane(index) {
    sessionState.armedTrack = sessionState.armedTrack === documentStore.project.tracks[index] ? null : documentStore.project.tracks[index];
    refreshViewport();
  },
  timelineTools: () => ({
    dock:editorNavigation.panelState !== 'top', total:bars(documentStore.project), time:timerLabel(projectSecs(documentStore.project)),
    follow:layoutState.autoFollow, zoom:Math.round(100 * viewport.zoom), height:layoutState.laneHeight,
  }),
  clipMode(mode) { homeState.clipMode = homeState.clipMode === mode ? '' : mode; refreshViewport(); },
  cycleDialog: () => cycleDialog(),
  journal: () => journal(),
  shareProject: () => sharing().catch(fail),
  regionTools: () => regionTools(),
  emptyRegion: () => emptyRegion(),
  editRegion: action => editRegion(action),
  editSections: () => editSections(),
  clipTools: () => clipTools(),
  toggleFollow: () => (layoutState.autoFollow = !layoutState.autoFollow),
  resizeLanes: () => resizeLanes(),
  setCycle: mode => setCycle(mode),
  timelineZoom: factor => factor === 1 ? fitTimeline() : zoomTime(factor),
  rulerView() {
    const active = secAt(documentStore.project, editorNavigation.bar);
    return {
      total:bars(documentStore.project), bar: editorNavigation.bar, range:playbackState.loop && layoutState.loopMode === 'range' ? customCycle : null,
      sections:documentStore.project.sections.map(z => ({
        start:z.start, bars:z.bars, label:z.title || sectionLabel(z), active:active === z, color:markers[z.id],
      })),
    };
  },
};

export { timelineControls };
