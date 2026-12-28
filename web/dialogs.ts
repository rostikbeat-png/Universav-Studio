import type { Section, Track } from '../src/core/project.d.ts';

export type SectionKind = Section['id'] | 'plain';

export interface DialogActions {
  // The track that the options dialog was opened for. Tracks of the starting set cannot be removed.
  trackDialog(): { index: number; name: string; locked: boolean; removable: boolean };
  setTrackName(index: number, name: string): void;
  cloneTrack(index: number): void;
  lockTrack(index: number): void;
  trackVst(index: number): void;
  clearTrack(index: number, remove: boolean): void;
  instruments(): Record<Track['inst'], string>;
  newTrack(instrument: string, name: string): void;
  sectionsDialog(): {
    rows: { bars: string; title: string; kind: SectionKind }[];
    kinds: Record<SectionKind, string>;
  };
  moveSection(index: number): void;
  repeatSection(index: number): void;
  addSection(): void;
  fragmentDialog(): {
    ranges: { bar: string; section: string }; range: 'bar' | 'section';
    clipboard: { name: string; bars: number } | null;
  };
  playFragment(range: string): void;
  copyFragment(range: string, cut: boolean): void;
  pasteFragment(): void;
  loopRange(): { from: number; to: number; total: number };
  setLoopRange(from: number, to: number): void;
  projectNotes(): string;
  saveNotes(text: string): void;
  rewindTo(index: number): void;
  binDialog(): { hosted: boolean; rows: { name: string; date: string }[] };
  // Restores a project or deletes it forever. Errors are shown in the dialog, the promise never rejects.
  binAction(index: number, purge: boolean): Promise<void>;
  // `own` is null for library sounds: they cannot be edited.
  soundDialog(): { id: string; credit: string; own: { tags?: string; note?: number; bpm?: number } | null };
  tagSound(id: string, tags: string, root: string, speed: string): void;
  textBrief(): string;
  copyBrief(area: HTMLTextAreaElement): void;
}
