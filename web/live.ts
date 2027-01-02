import type { HandPad } from '../src/core/hand-pads.ts';

export interface LiveActions {
  // The pads of an empty project, null when they have no place. `notes` is what was played and is not in the song yet,
  // `heard` while the loop goes round. Times are seconds of the page clock.
  padsView(): { bars: number; count: number; heard: boolean;
    pads: { id: HandPad; color: string; ready: boolean; on: boolean; notes: { s: number; d: number }[] }[] } | null;
  preparePads(): void;
  pressPad(id: HandPad, time?: number): void;
  releasePad(id: HandPad, time?: number): void;
  keepPads(): void;
  clearPads(): void;
  hidePads(): void;
  // `first` is the note of the first key. `track` is empty when no track with an instrument is selected.
  playKeysView(): { on: boolean; first: string; track: string };
  setPlayKeys(on: boolean): void;
  movePlayOctave(by: number): void;
  // `text` explains why no notes can come, empty when they can.
  midiInputView(): {
    state: 'off' | 'none' | 'asking' | 'refused' | 'on'; chosen: string; text: string;
    inputs: { id: string; name: string }[];
  };
  connectMidi(): void;
  chooseMidi(id: string): void;
  metronomeView(): {
    countIn: number; volume: number; accent: boolean; grid: boolean; step: number; tapped: number | null; bpm: number;
  };
  setClick(change: { volume?: number; accent?: boolean }): void;
  setCountIn(bars: number): void;
  setNoteGrid(on: boolean): void;
  tapBeat(time: number): void;
}
