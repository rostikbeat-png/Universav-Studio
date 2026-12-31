import { refreshSelection, refreshViewport } from '../workspace.js';
import { clipBuf } from '../audio.js';
import { editRegion, emptyRegion, insertSound, regionTools } from '../desk.js';
import { fitTimeline, layoutPanels, markers, moveTimelineClip, setCycle, setPanel, splitter, timelineLane, timerLabel, trackOptions, zoomTime } from '../desktop.js';
import { adjust, clipTools, editSections } from '../editor.js';
import { rec } from '../io.js';
import { mixPanel } from '../mixing.js';
import { $, bank, sectionLabel } from '../music.js';
import { bars, projectSecs, secAt } from '../offline-core.ts';
import { resetPick } from '../roll.js';
import { clipAction, customCycle, cycleDialog, journal } from '../session.js';
import { sharing } from '../sharing.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, homeState, layoutState,
  playbackState, sessionState, viewport } from '../state.js';
import { fail, focusTrack, wavePath } from '../ui.js';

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
  async timelineWave(note) {
    try { return wavePath(await clipBuf(note, documentStore.project)); }
    catch { return null; }
  },
  timelineTracks: () => ({
    lanes:documentStore.project.tracks.map(timelineLane), zoom: viewport.zoom, mode:homeState.clipMode, total:bars(documentStore.project), bar: editorNavigation.bar, clipIndex:editorSelection.clip, recording:rec?.state === 'recording',
  }),
  focusLane: (index, at, clip) => focusTrack(index, at, clip),
  laneOptions: index => trackOptions(index),
  laneEffects(index, resetClip) {
    editorSelection.track = index;
    if (resetClip) editorSelection.clip = 0;
    editorSettings.masterEdit = false;
    resetPick();
    editorNavigation.pane = 'fx';
    editorNavigation.panelState = 'both';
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
    browser:!!$('browser'), total:bars(documentStore.project), time:timerLabel(projectSecs(documentStore.project)), mode:homeState.clipMode,
    cycle:layoutState.loopMode, range:customCycle?.join('–'), follow:layoutState.autoFollow, zoom:Math.round(100 * viewport.zoom),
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
  setCycle: mode => setCycle(mode),
  timelineZoom: factor => factor === 1 ? fitTimeline() : zoomTime(factor),
  expandTimeline: () => setPanel('top'),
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
