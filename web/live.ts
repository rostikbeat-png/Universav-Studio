export interface LiveActions {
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
