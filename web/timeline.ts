import type { Track } from '../src/core/project.d.ts';
import type { WavePicture } from '../src/core/wave-shape.ts';
import type { AutomationParam } from './automation';
import type { TrackIcon } from './editor';

export interface Lane {
  track: Track;
  selected: boolean;
  armed: boolean;
  audible: boolean;
  color: string;
  icon: TrackIcon;
  instrument: string;
  effects: string[];
  regions: { start: number; bars: number }[];
  sounds: string[];
}

// An option of a part while it is heard. `track` can be the one after the last: the part would get a new track.
export interface Ghost {
  track: number;
  start: number;
  bars: number;
  name: string;
  title: string;
  icon: TrackIcon;
  color: string;
  drum: boolean;
  notes: Track['notes'];
}

export interface TimelineView {
  lanes: Lane[];
  zoom: number;
  mode: string;
  recording: boolean;
  total: number;
  // The control whose curve is open under the selected track, or an empty string.
  curve: AutomationParam | '';
  bar: number;
  clipIndex: number;
  ghost: Ghost | null;
}

export interface TimelineActions {
  splitter(event: React.PointerEvent<HTMLDivElement>): void;
  resetSplit(): void;
  moveClip(event: React.PointerEvent<HTMLButtonElement>, index: number, clip: number): void;
  clipAction(index: number, clip: number, bar: number): void;
  dropSound(index: number, bar: number, id: string): void;
  timelineWave(note: Track['notes'][number], index: number, pixels: number): Promise<WavePicture | null>;
  timelineTracks(): TimelineView;
  // The tracks of this view are in the page now.
  // null: the picture of the start page was drawn.
  timelineDrawn(view: TimelineView | null): void;
  focusLane(index: number, bar?: number, clip?: number): void;
  openClip(index: number, bar: number, clip: number): void;
  toggleCurve(): void;
  showCurve(param: AutomationParam): void;
  previewLane(index: number, field: 'vol' | 'pan', value: number): void;
  removeLane(index: number): void;
  clipToProducer(): void;
  laneOptions(index: number): void;
  laneEffects(index: number, resetClip: boolean): void;
  adjustLane(index: number, field: 'vol' | 'pan', value: number): void;
  armLane(index: number): void;
  timelineTools(): {
    dock: boolean; total: number; time: string; follow: boolean; zoom: number; height: 'low' | 'medium' | 'high';
  };
  clipMode(mode: 'cut' | 'mute'): void;
  cycleDialog(): void;
  journal(): void;
  shareProject(): void;
  regionTools(): {audio: boolean; name: string; bar: number; exists: boolean; split: boolean};
  emptyRegion(): void;
  editRegion(action: 'copy' | 'split' | 'delete'): void;
  editSections(): void;
  clipTools(): void;
  toggleFollow(): boolean;
  resizeLanes(): void;
  setCycle(mode: string): void;
  timelineZoom(factor: .8 | 1 | 1.25): void;
  rulerView(): {
    total: number; bar: number; range: [number, number] | null;
    sections: {start: number; bars: number; label: string; active: boolean; color: string}[];
  };
  addTrack(): void;
}
