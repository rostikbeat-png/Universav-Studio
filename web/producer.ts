import type { Note } from '../src/core/project.d.ts';

type Pair = [string, string];

export interface EngineSummary {
  title: string;
  hint: string;
  entries: { id: string; label: string; available: boolean; description: string }[];
}

export interface EngineView {
  current: string;
  hosted: boolean;
  groups: { label: string; items: { id: string; label: string; enabled: boolean; locked: boolean }[] }[];
  about: string;
  unavailable: boolean;
  reason: string;
  notice: string;
  quota: { remaining: number; daily: number } | null;
  shared: { remaining: number; limit: number } | null;
}

export interface Change { title: string; before: string; after: string; detail?: string }

export interface SongSteps {
  done: number; total: number; next: string;
  rows: {
    from: number; to: number; label: string;
    parts: { label: string; state: 'done' | 'skipped' | 'current' | 'todo'; note: string }[];
  }[];
}

// `open`: the card waits for an answer. `live`: the last tool of its kind, the older ones are only a record.
// `stale`: the project changed, so the card can no longer be applied.
export type ChatCard = { id: string; open: boolean; live: boolean } & (
  | { kind: 'consent'; service: string; about: string; text: string; rules: boolean }
  | { kind: 'edit'; title: string; changes: Change[]; notDone: string[]; items: Pair[]; warnings: string[]; canListen: boolean; stale: boolean }
  | {
    kind: 'parts'; title: string; replaced: number; rules: boolean; model: string; phrase: number;
    // The option that is heard now, or -1.
    heard: number; color: string; drum: boolean; target: string;
    items: { name: string; notes: Note[]; low: string; high: string }[]; cost: number; stale: boolean;
  }
  | { kind: 'plan'; arrangement: ArrangementPlan; model: string; notes: { credits: number; disabled: boolean; article: string; note: string } | null; stale: boolean }
  | { kind: 'created'; name: string }
  | { kind: 'report'; report: { name: string; items: Pair[]; warnings: string[] } }
  | { kind: 'guide'; song: SongSteps | null }
  | { kind: 'sounds' | 'clip' | 'levels' });

export interface UserMessage { id: string; role: 'user'; text: string; place: string; at: number; mine: boolean }
export interface ProducerMessage {
  id: string; role: 'producer'; text: string; at: number; mine: boolean;
  state: 'work' | 'wait' | 'done' | 'stopped' | 'failed';
  // What happens now, since when, and the milliseconds of work before that.
  phase: string; since: number; worked: number;
  model: string;
  sent: { service: string; model: string; data: string; more: string }[];
  error: string;
  steps: { label: string; state: 'todo' | 'now' | 'done' | 'skipped' | 'left' }[];
  lines: { state: 'done' | 'skipped' | 'undone' | 'info'; text: string }[];
  // Only the newest step of the undo history can be undone from here.
  changes: { title: string; state: string; newest: boolean }[];
  cards: ChatCard[];
  question: { text: string; choices: string[] } | null;
  next: string[];
  retry: boolean;
}
export type ChatMessage = UserMessage | ProducerMessage;

// Where the user is in the messages. `beat`: what the chat has shown of a beat that a model writes, none, work, stopped or ready.
export interface ChatPlace { top: number; end: boolean; beat: string }

export interface ChatView {
  key: string;
  draft: string;
  // Grows when the text in the prompt was set from outside.
  typed: number;
  loading: boolean;
  trouble: string;
  messages: ChatMessage[];
  earlier: number;
  queue: { key: string; text: string }[];
  state: 'idle' | 'work' | 'wait';
  // A new card that should get the keyboard focus once.
  focus: string;
  talk: { place: string; places: { id: string; label: string; locked: boolean }[] };
  engine: EngineView;
  cost: number;
  permissions: number;
  examples: string[];
  tips: string[];
  longest: number;
  beat: BeatView | null;
}
export type CardAnswer = 'yes' | 'no' | 'rules' | 'more' | 'skip' | number | { notes: true; article: string };

export interface ProducerActions {
  chatView(): ChatView;
  chatDraft(text: string): void;
  chatPrompt(text: string): void;
  chatSubmit(): void;
  chatStop(): void;
  chatClear(): void;
  chatExample(text: string): void;
  chatNext(message: string, index: number): void;
  chatChoose(message: string, index: number): void;
  chatRetry(message: string): void;
  chatUndo(message: string, index: number): void;
  chatDequeue(key: string): void;
  chatRunQueued(key: string): void;
  chatAnswer(card: string, value: CardAnswer): void;
  // An edit: false is the song before it, true after it. A part: the number of the option, null without the part.
  chatListen(card: string, what: boolean | number | null): void;
  chatGuide(action: 'next' | 'skip' | 'stop'): void;
  chatTool(op: string): void;
  chatOpenCreated(message: string): void;
  chatPlace(id: string): void;
  chatDrop(place: unknown): boolean;
  chatModel(id: string): void;
  chatRevoke(): void;
  chatEarlier(): void;
  chatReload(): void;
  chatScroll(value: ChatPlace): void;
  chatScrolled(): ChatPlace | null;
  chatFocused(): void;
  openChat(text: string): void;
  stopListening(): void;
  swapSides(): void;
  // From this bar to the end. With `rules`: the same plan as the studio rules write it.
  listenBeat(from: number, rules: boolean): void;
  pauseBeat(): void;
  continueBeat(): void;
  rewriteBeat(step: number): void;
  fillBeat(): void;
  saveBeat(): void;
  rejectBeat(): void;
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
type BeatStep = 'done' | 'writing' | 'waiting' | 'todo' | 'rules';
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
  steps: { label: string; kind: BeatStep; note: string; sounds: string }[];
  // The beat in small. `answer` counts the answers of the model for a part, `heard`: this beat plays now.
  map: { bars: number; heard: boolean; rows: { label: string; kind: BeatStep; note: string; answer: number; color: string; drum: boolean; notes: Note[] }[] };
  // What Wikipedia says about the artist, or why there is nothing.
  about: { title: string; text: string; url: string } | null;
  alone: string;
  heard: boolean;
  // Requests that the beat still needs, and the credits of today.
  left: number;
  credits: number;
}
