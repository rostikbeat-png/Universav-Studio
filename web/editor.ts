import type { Track } from '../src/core/project.d.ts';

export type Pane = 'audio' | 'notes' | 'mix' | 'fx' | 'lyrics';
export type TrackIcon = 'drum' | 'bass' | 'keys' | 'note' | 'waves' | 'audio-lines' | 'mic' | 'audio';

export interface EditorView {
  pane: Pane;
  name: string;
  inst: Track['inst'];
  place: string;
  volume: number;
  expanded: boolean;
  master: boolean;
}

export type InstrumentParam = 'cut' | 'duck' | 'attack' | 'release' | 'detune';

export interface EffectsView {
  track: Track | null;
  name: string;
  section: string;
  start: number;
  rack: Track['rack'];
  names: Record<string, string>;
  instruments: Record<string, string>;
  kitNames: string[];
  waveforms: string[];
  sampleName: string;
  // Index of the track, -1 for the master.
  channel: number;
  // Per effect of the rack: has an automation curve; the track that a sidechain listens to, or -1.
  moving: boolean[];
  sourceOf: number[];
  sources: { name: string; index: number }[];
}

export interface AudioView {
  recording: boolean;
  latency: number;
  index: number;
  clips: string[];
  takes: number;
  clip: Track['notes'][number] | null;
  fadeIn: number;
  fadeOut: number;
}

export interface NoteToolsView {
  drum: boolean;
  from: number;
  to: number;
  end: number;
  count: number;
  small: boolean;
  snap: number;
  swing: number;
  label: string;
  picked: number;
  force: number;
  length: number;
}
export interface NoteSettingsView {
  note: Track['notes'][number];
  end: number;
  pitches: string[];
}

interface GridView {
  notes: Track['notes'];
  start: number;
  pitches: string[];
  picked: ReadonlySet<number>;
}

export interface DrumView extends GridView {
  colors: string[];
  mapped: number[];
}

export interface RollView extends GridView {
  end: number;
  height: number;
  small: boolean;
  fingerprint: string;
  tone: string;
  key: number;
  scale: number[];
}

export interface EditorActions {
  rollView(): RollView;
  drumView(): DrumView;
  audition(pitch: number): void;
  rollDown(event: React.PointerEvent<HTMLDivElement>, velocity: boolean): void;
  togglePad(pitch: number, step: number, index: number, shift: boolean): void;
  noteToolsView(): NoteToolsView;
  rollSpan(value: number): void;
  rollSnap(value: number): void;
  quantize(): void;
  setSwing(value: number): void;
  setForce(value: string): void;
  setLength(value: string): void;
  noteSettings(): void;
  noteSettingsView(): NoteSettingsView;
  applyNote(): void;
  editNotes(mode: 'copy' | 'delete', close?: boolean): void;
  audioView(): AudioView;
  selectClip(index: number): void;
  layerMenu(): void;
  previewClip(): void;
  clipEdit(key: 's' | 'd' | 'fadeIn' | 'fadeOut' | 'shift', value: number): void;
  clipEdit(key: 'rev', value: boolean): void;
  syncClip(): void;
  removeClip(): void;
  selectTake(index: number): void;
  vocalTool(correct: boolean): void;
  sliceAudio(count: 0 | 8): void;
  slicesView(): { count: number; order: number[] };
  hitPad(index: number): void;
  splitAt(time: number): void;
  clearSlices(): void;
  arrangeSlices(): void;
  effectsView(): EffectsView;
  fxChannel(master: boolean): void;
  fxPreset(index: number): void;
  setInstrument(key: 'inst' | 'wave' | 'second', value: string): void;
  chooseKit(index: number): void;
  renameTrack(): void;
  instrumentParam(key: InstrumentParam, value: number): void;
  sectionVolume(start: number, value: number): void;
  toggleEffect(index: number): void;
  moveEffect(index: number, direction: -1 | 0 | 1): void;
  effectValue(index: number, value: number, band?: number): void;
  addEffect(id: string): void;
  effectNumber(index: number, name: string, value: number): void;
  effectSource(index: number, source: number): void;
  compareLimiter(index: number): void;
  showVst(): void;
  editorView(): EditorView;
  openPane(key: Pane): void;
  openEditor(): void;
  closeEditor(): void;
  toggleDock(pane: Pane | 'masterFx'): void;
  saveTrackMidi(): void;
  trackLevel(field: 'vol' | 'pan', value: number): void;
  previewLevel(field: 'vol' | 'pan', value: number): void;
  instrumentView(): { icon: TrackIcon; group: string; sound: string; vol: number; pan: number; panCurve: boolean; locked: boolean };
  instrumentList(): { current: string; groups: { id: string; label: string; items: { id: string; label: string }[] }[] };
  openInstruments(): void;
  previewInstrument(id: string): void;
  useSound(id: string): void;
  trackOptions(): void;
  expandEditor(): void;
  lyricsView(): { start: number; words: string; sections: {start: number; label: string}[] };
  editorBar(index: number): void;
  hookIdea(): void;
}
