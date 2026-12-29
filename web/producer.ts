import type { Note } from '../src/core/project.d.ts';

export interface EngineSummary {
  title: string;
  hint: string;
  entries: { id: string; label: string; available: boolean; description: string }[];
}

export interface EngineView {
  toolsLabel: string;
  current: string;
  pending: boolean;
  hosted: boolean;
  original: boolean;
  studioMode: boolean;
  groups: { label: string; items: { id: string; label: string; enabled: boolean; locked: boolean }[] }[];
  about: string;
  guide: { title: string; models: { id: string; name: string; about: string; locked: boolean; state: string }[] };
  parts: boolean;
  unavailable: boolean;
  blueprint: boolean;
  gptReady: boolean;
  provider?: string;
  reason: string;
  shared: { remaining: number; limit: number } | null;
  engines: EngineSummary;
}

export interface PanelView {
  remote: boolean;
  hosted: boolean;
  body: 'parts' | 'tools' | 'plan' | 'local';
  track: number;
  name: string;
  bar: number;
  bars: number;
  tone: string;
  bpm: number;
}

export interface LocalProducerView {
  hosted: boolean;
  busy: boolean;
  message: string;
  warning: boolean;
  undo: boolean;
  plan: { fresh: boolean; again: boolean; title: string; text: string; changes: string } | null;
  seed: number;
  dna: { name: string; value: number }[];
  about: string;
  credits: string;
  draft: string;
  scope: string;
  scopes: [string, string][];
}

export interface ProducerActions {
  producerPanel(): PanelView;
  swapSides(): void;
  openHistory(): void;
  localProducer(): LocalProducerView;
  // Without a text: the draft in the field.
  askProducer(text?: string): void;
  varyBeat(kind: 'scheme' | 'sounds' | 'notes'): void;
  listenLocal(after: boolean): void;
  acceptLocal(): void;
  rejectLocal(): void;
  undoReport(): void;
  hideReport(): void;
  setDna(index: number, value: number): void;
  draftTask(value: string): void;
  producerScope(value: string): void;
  openBrief(): void;
  planView(): PlanView;
  listenPlan(after: boolean): void;
  stopPlan(): void;
  approvePlan(): void;
  rejectPlan(): void;
  openCreated(): void;
  beatView(): BeatView | null;
  startBeat(data: FormData): void;
  // From this bar to the end. With `rules`: the same plan as the studio rules write it.
  listenBeat(from: number, rules: boolean): void;
  pauseBeat(): void;
  continueBeat(): void;
  rewriteBeat(step: number): void;
  fillBeat(): void;
  saveBeat(): void;
  rejectBeat(): void;
  producerForm(): BriefView;
  editBrief(field: string, value: string): void;
  requestPlan(data: FormData): void;
  arrangementRules(): void;
  toolsView(): ToolsView;
  chooseTool(id: string): void;
  editTool(id: string, value: string): void;
  requestTool(data: FormData): void;
  applyTool(): void;
  rejectTool(): void;
  engineView(command: boolean): EngineView;
  producerTask(creation: boolean): void;
  producerTools(): void;
  producerParts(): void;
  partsView(): PartsView;
  editPart(field: 'role' | 'from' | 'to' | 'track' | 'prompt', value: string): void;
  partPlace(from: number, to: number): void;
  partEngine(id: string): void;
  requestParts(data: FormData): void;
  // Without a number: the song as it is now.
  listenPart(index: number | null): void;
  choosePart(index: number): void;
  rejectParts(): void;
  nextPart(): void;
  songStep(action: 'start' | 'skip' | 'stop'): void;
  talkPlace(id: string): void;
  forgetTalk(): void;
  takeStep(id: string): void;
  producerModel(model: string): void;
  commandEngine(model: string): void;
}

type Pair = [string, string];
interface Change { title: string; before: string; after: string; detail?: string }

// What the last edit changed in the project, which wishes had no effect and what usually comes next.
export interface Outcome { done: Change[]; notDone: string[]; steps: Pair[] }

// The conversation with a model. `sent` holds the offered context for stale-form checks.
export interface TalkView {
  model: string;
  share: { label: string; preview: string; empty: string } | null;
  sent: string;
  text: string;
  places: { id: string; label: string; locked: boolean }[];
  place: string;
  turns: { asked: string; outcome: string }[];
  note: string;
}

type ToolPlan =
  | { kind: 'changes'; changes: Change[]; notDone: string[] }
  | { kind: 'pitch'; notes: string; items: Pair[]; warnings: string[] }
  | { kind: 'mid-side'; items: Pair[]; warnings: string[] };

export interface ToolsView {
  choice: string;
  groups: [string, Pair[]][];
  pending: boolean;
  status: string;
  label: string;
  plan: ToolPlan | null;
  outcome: Outcome | null;
  report: { name: string; items: Pair[]; warnings: string[] } | null;
  fields: {
    id: string; label: string; type?: 'text' | 'textarea' | 'number'; value: string;
    min?: number; max?: number; step?: number; options?: [string | number, string][];
  }[];
  hint?: string;
  disabled: boolean;
  remote: { remaining: number; daily: number; consent: string } | null;
  // Only for a model, the rules know no conversation.
  talk: TalkView | null;
}

export interface PartsView {
  pending: boolean;
  outcome: Outcome | null;
  status: string;
  error: boolean;
  formKey: number;
  consentKey: number;
  last: number;
  rangeText: string;
  request: { track: number | 'new'; role: string; from: number; to: number; mode: 'add' | 'replace' };
  // Notes that a rewrite takes away.
  replaced: number;
  prompt: string;
  from: string;
  to: string;
  roles: Pair[];
  places: { from: number; to: number; label: string; active: boolean }[];
  tracks: Pair[];
  remote: { remaining: number; daily: number; consent: string } | null;
  talk: TalkView | null;
  disabled: boolean;
  submit: string;
  options: {
    title: string; replaced: number; rules: boolean; model: string; phrase: number; color: string; drum: boolean;
    items: { name: string; notes: Note[]; low: string; high: string }[];
  } | null;
  next: string | null;
  song: {
    done: number; total: number;
    rows: {
      from: number; to: number; label: string;
      parts: { label: string; state: 'done' | 'skipped' | 'current' | 'todo'; note: string }[];
    }[];
  } | null;
}

export interface BriefView {
  original: boolean;
  pending: boolean;
  promptText: string;
  hint: string;
  placeholder: string;
  local: boolean;
  available: boolean;
  disabled: boolean;
  consent: string;
  talk: TalkView | null;
  snapshot: string;
  genres: string;
  fields: { id: 'genre' | 'tempo' | 'key' | 'bars'; label: string; options: Pair[]; value: string }[];
}

export interface ArrangementPlan {
  kind: 'original';
  style: string;
  duration: string;
  tempo: number;
  key: string;
  bars: number;
  roles: string[];
  sections: {
    label: string; start: number; bars: number; energy: string; level: number; focus: string;
  }[];
}

// A beat whose notes a model writes. It is in memory only until the user saves it.
export interface BeatView {
  state: 'reading' | 'waiting' | 'writing' | 'stopped' | 'ready' | 'saving';
  busy: boolean;
  model: string;
  arrangement: ArrangementPlan;
  status: string;
  error: string;
  // The time of the next request, 0 when nothing is awaited.
  until: number;
  stopping: boolean;
  steps: { label: string; kind: 'done' | 'writing' | 'waiting' | 'todo' | 'rules'; note: string; sounds: string }[];
  // What Wikipedia says about the artist, or why there is nothing.
  about: { title: string; text: string; url: string } | null;
  alone: string;
  heard: boolean;
  // Requests that the beat still needs, and the credits of today.
  left: number;
  credits: number;
}

export interface PlanView {
  original: boolean;
  pending: boolean;
  error: boolean;
  status: string;
  created: boolean;
  quota: { remaining: number; daily: number } | null;
  outcome: Outcome | null;
  preview: ArrangementPlan & { beat: { credits: number; disabled: boolean; article: string; note: string; consent: string } | null } | { kind: 'mix'; edits: { track: string; change: string }[] } | null;
}
