import type { Project, Section, Track } from '../src/core/project.d.ts';

import type { MixGenre } from '../src/core/tone-match.ts';
import type { ToneMatch } from './mix-master';

export type SectionKind = Section['id'] | 'plain';

type LimiterMetrics = { peak: number; lufs: number; crest: number };
type LimiterView = { status: 'loading' } | { status: 'error'; message: string } | {
  status: 'ready'; a: LimiterMetrics; b: LimiterMetrics; same: boolean; smooth: boolean;
  first: number; last: number; playing?: 'a' | 'b';
};

type MasterPlan = NonNullable<Project['master']['processing']>;
type MasterMetrics = ReturnType<typeof import('../src/core/audio-buffer.ts').masteringMetrics>;
export type MasterTone = Pick<MasterPlan, 'low' | 'mid' | 'high' | 'ratio' | 'threshold'>;
export interface MasterReport {
  plan: MasterPlan; model: string; before: MasterMetrics; after: MasterMetrics;
  overloaded: boolean; target: number;
  // Highest sample peak of the master and how many dB of the peaks the limiter takes.
  ceiling: number; cut: number;
  // The eight bands of the tone match, null when nothing audible changes.
  gains: number[] | null;
  compared: { genre?: MixGenre; name?: string } | null;
  limits: Record<keyof MasterTone, { minimum: number; maximum: number }>;
}
type MasterTarget = MasterPlan['target'];
type MasterEngine = 'rules' | 'qwen';

export type LayerMode = 'tracks' | 'zip' | 'double';

export interface DialogActions {
  processLayers(mode: LayerMode, progress: (value: number) => void): Promise<void>;

  masteringControls(): {
    chosen: MasterTarget; engine: MasterEngine; busy: boolean; targets: Record<MasterTarget, number>;
    available: boolean; enabled?: boolean; cancelLabel: string;
    match: ToneMatch; amount: number; reference: { name: string; lufs: number; peak: number } | null;
  };
  masterTarget(target: MasterTarget): void;
  masterEngine(engine: MasterEngine): void;
  runMastering(): void;
  cancelMastering(): void;
  toggleMastering(): void;
  masteringReport(): MasterReport | null;
  refineMastering(tone: MasterTone): void;
  auditionMastering(after: boolean): void;
  stopMastering(): void;
  applyMastering(tone: MasterTone): void;

  limiterView(): LimiterView;
  listenLimiter(key: 'a' | 'b'): void;
  stopLimiter(): void;
  chooseLimiter(smooth: boolean): void;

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
  // `members` is null when only a copy can be shared: offline, not saved yet, or a project of somebody else.
  shareDialog(): { hosted: boolean; members: { email: string }[] | null };
  shareWith(action: 'invite' | 'revoke', email: string): void;
  // No names: the server runs without VST3.
  vstDialog(): { names: string[]; kinds: Record<string, string> };
  // Errors are shown in the dialog, the promise never rejects.
  renderVst(plugin: number, kind: string): Promise<void>;
  arrangementReport(): { active: number; total: number; empty: number; bars: number; master: number; high: number };
  saveNotice(): { original: string; copy: string; removed?: boolean };
  closeSaveNotice(): void;
}
