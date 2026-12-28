type Pair = [string, string];

export interface FinderView {
  request: string;
  busy: boolean;
  done: boolean;
  note: string;
  notes: string[];
  count: string;
  target: string;
  sampler: string;
  cards: { id: string; name: string; details: string; near: boolean; playing: boolean; loop: boolean }[];
  // Null without a signed-in server session. `query` is the text a click would send.
  online: { query: string; sent: string; source: string } | null;
}

export interface ClipView {
  clips: Pair[];
  clip: string;
  locked: boolean;
  imported: boolean;
  instruments: Pair[];
  instrument: string;
  busy: boolean;
  note: string;
  plan: { count: number; confidence: number; warnings: string[]; notes: string } | null;
}

export interface LevelsView {
  scope: string;
  scopes: Pair[];
  busy: boolean;
  error: string;
  report: { name: string; stale: boolean; items: Pair[]; advice: string[]; warnings: string[] } | null;
}

export interface ProducerSoundActions {
  finderView(): FinderView;
  draftSound(text: string): void;
  findSounds(text: string): void;
  hearFound(id: string): void;
  addFound(id: string, keys: boolean): void;
  searchOnlineFound(): void;
  clipView(): ClipView;
  chooseClip(value: string): void;
  chooseInstrument(key: string): void;
  prepareInstrument(): void;
  hearInstrument(): void;
  applyInstrument(): void;
  rejectInstrument(): void;
  sliceClip(): void;
  levelsView(): LevelsView;
  measureLevels(scope: string): void;
}
