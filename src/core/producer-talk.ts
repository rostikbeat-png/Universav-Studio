import { keys } from './music-theory.ts';
import { trackRole } from '../mix-plan.mjs';

type TalkSong = import('./project.d.ts').Project;
type TalkEdit = import('./edit-history.ts').HistoryEntry;
type TalkAction = { op: string } & Record<string, unknown>;

// One request that a model answered and what became of its plan. It lives in the memory of the page.
export interface TalkMemo {
  asked: string;
  state: 'open' | 'applied' | 'undone' | 'rejected' | 'impossible' | 'answered';
  changes: readonly string[];
  // The step of the undo history that has the change now.
  edit?: TalkEdit;
}
// What goes along with the next request. Track and bars are one-based, `to` is inclusive.
export interface TalkTarget { track?: number; from?: number; to?: number }
export interface TalkContext { previous?: { asked: string; result: string }[]; target?: TalkTarget }

// The body of a request has 4096 bytes. The free Groq plan has 8000 tokens a minute for the rules, the schema, the
// question and the answer together: with earlier requests the whole question stays below `input` characters.
export const talkLimits = { turns: 4, asked: 200, result: 160, length: 1200, bytes: 2400, input: 6500 };

const talkWords = { open: 'not applied', applied: 'applied', undone: 'undone', rejected: 'rejected', impossible: 'not possible', answered: 'answered' };
// A result has fixed words and numbers only. The server refuses any other text here.
export const talkResult = new RegExp(`^(?:${Object.values(talkWords).join('|')})(?:: [\\w #%.,;()>+/-]+)?$`);

export function talkFits(context: TalkContext) {
  const text = JSON.stringify(context);
  return text.length <= talkLimits.length && new TextEncoder().encode(text).length <= talkLimits.bytes;
}

// Cut only at a space: the first half of a word could look like a link, and the server refuses links.
function talkWish(text: string) {
  if (text.length <= talkLimits.asked) return text;
  const end = text.lastIndexOf(' ', talkLimits.asked - 2);
  return end > 0 ? text.slice(0, end) + ' …' : '';
}

function talkOutcome({ state, changes }: TalkMemo) {
  const word = talkWords[state];
  let text = '', left = changes.length;
  for (const change of changes) {
    const longer = text + (text ? '; ' : ': ') + change;
    if (word.length + longer.length + '; +99 more'.length > talkLimits.result) break;
    text = longer;
    left--;
  }
  return word + text + (text && left ? `; +${left} more` : '');
}

// The newest requests that fit, the oldest of them first, and the chosen place. Null when there is nothing to send.
export function talkContext(project: TalkSong, memos: readonly TalkMemo[], target: TalkTarget | null, task: string): TalkContext | null {
  const place = target ? { target } : {};
  // The numbers of every unlocked track go too. The chat and the notes for a part have a limit of their own,
  // see assistantSnapshot() and partContext().
  const song = 700 + 128 * project.tracks.filter(t => !t.lock).length + 40 * project.sections.length;
  const room = task === 'parts' || task === 'assistant' ? talkLimits.length : talkLimits.input - song;
  let previous: NonNullable<TalkContext['previous']> = [];
  for (const memo of memos.slice(-talkLimits.turns).reverse()) {
    const longer = [{ asked: talkWish(memo.asked), result: talkOutcome(memo) }, ...previous];
    if (!longer[0].asked || JSON.stringify(longer).length > room || !talkFits({ previous: longer, ...place })) break;
    previous = longer;
  }
  return previous.length || target ? { ...(previous.length ? { previous } : {}), ...place } : null;
}

const talkPercent = (n: number) => Math.round(n * 100);

// What a plan changes, with the values before and after it. Names of tracks, sections and the project are left out.
export function talkChanges(project: TalkSong, actions: readonly TalkAction[]): string[] {
  return actions.map(({ op, track, name: _, ...rest }) => {
    const lane = typeof track === 'number' ? project.tracks[track - 1] : undefined, strip = lane ?? project.master;
    const who = lane ? `track ${track} (${trackRole(lane)})` : typeof track === 'number' ? `track ${track}` : track;
    if (op === 'tempo') return `tempo ${project.bpm}->${rest.value}`;
    if (op === 'swing') return `swing ${talkPercent(project.swing || 0)}->${rest.value}`;
    if (op === 'key') return `key ${keys[project.key]} ${project.mode}->${rest.key} ${rest.mode}`;
    if (op === 'mix') {
      const { field, value } = rest;
      const before = field === 'gain' ? talkPercent(strip.vol) : field === 'pan' ? talkPercent(strip.pan ?? 0) :
        !!(field === 'mute' ? lane?.mute : lane?.solo);
      return `${who} ${field} ${before}->${value}`;
    }
    if (op === 'fx') {
      const { effect, value, on } = rest, old = strip.rack.find(f => f.id === effect);
      const before = old?.on ? effect === 'eq' ? old.v : talkPercent(old.v) : 'off';
      return `${who} ${effect} ${before}->${on ? value : 'off'}`;
    }
    const words = Object.entries(rest).map(([key, value]) => key === 'action' ? value : `${key} ${value}`);
    // The new track has no number yet.
    if (op === 'track') return ['new track', ...words].join(' ');
    return [op, ...(op === 'section' ? [] : [who]), ...words].join(' ');
  });
}

export const talkPart = ({ role, track, from, to }: { role: string; track: number | 'new'; from: number; to: number }, feel?: string) =>
  [`${role} part`, ...(feel ? [feel] : []), track === 'new' ? 'new track' : `track ${track}`, `bars ${from}-${to}`].join(', ');

// Undo and redo move steps between the two lists of the history. One step can stand for several edits.
export function talkMoved(memos: readonly TalkMemo[], moved: readonly TalkEdit[], edit: TalkEdit | undefined, redo: boolean) {
  for (const memo of memos) {
    if (!memo.edit || !moved.includes(memo.edit)) continue;
    memo.state = redo ? 'applied' : 'undone';
    memo.edit = edit;
  }
}

export type NextStep = { id: 'part'; role: 'drums' | 'bass' | 'chords' | 'lead' } | { id: 'mix' | 'measure' };

// What usually comes next for this song, at most two steps. The same project always gives the same steps.
export function nextSteps(project: TalkSong, { mixed, canMix }: { mixed: boolean; canMix: boolean }): NextStep[] {
  const played = new Set(project.tracks.filter(t => t.notes.some(n => !n.muted)).map(t => trackRole(t)));
  const missing = (['drums', 'bass', 'chords', 'lead'] as const).find(role => !played.has(role));
  const steps: NextStep[] = missing ? [{ id: 'part', role: missing }] : [];
  // One part has nothing to be balanced with.
  if (played.size > 1) steps.push({ id: mixed || !canMix ? 'measure' : 'mix' });
  return steps;
}

type Wish = readonly [uk: string, en: string];
const partWishes: Record<string, { add: Wish; own: readonly Wish[] }> = {
  drums: { add: ['Додай барабани', 'Add drums'], own: [['Зроби барабани живішими', 'Make the drums livelier'], ['Зроби барабани гучнішими', 'Make the drums louder']] },
  bass: { add: ['Додай бас', 'Add bass'], own: [['Напиши інший бас', 'Write another bass'], ['Зроби бас гучнішим', 'Make the bass louder']] },
  chords: { add: ['Додай акорди', 'Add chords'], own: [['Напиши інші акорди', 'Write other chords'], ['Додай ревер на акорди', 'Add reverb to the chords']] },
  lead: { add: ['Додай мелодію', 'Add a melody'], own: [['Перепиши мелодію', 'Write another melody'], ['Додай ехо на мелодію', 'Add echo to the melody']] },
  atmosphere: { add: ['Додай атмосферу', 'Add atmosphere'], own: [['Напиши іншу атмосферу', 'Write another atmosphere'], ['Зроби атмосферу тихішою', 'Make the atmosphere quieter']] },
  percussion: { add: ['Додай перкусію', 'Add percussion'], own: [['Напиши іншу перкусію', 'Write other percussion'], ['Зроби перкусію тихішою', 'Make the percussion quieter']] },
};
// Four wishes to begin with, in both languages: about the chosen track, then what the song needs. The studio understands
// every one of them without a model, readWish() knows these words.
export function firstWishes(project: TalkSong, index: number): Wish[] {
  const lane = project.tracks[index], role = trackRole(lane), number = index + 1;
  const own: readonly Wish[] = lane.lock || !lane.notes.length ? [] : role in partWishes ? partWishes[role].own :
    [[`Зроби доріжку ${number} гучнішою`, `Make track ${number} louder`], [`Додай ревер на доріжку ${number}`, `Add reverb to track ${number}`]];
  const add = !lane.lock && !lane.notes.length && role in partWishes ? [partWishes[role].add] : [];
  const steps = nextSteps(project, { mixed: false, canMix: true }).map((step): Wish => step.id === 'part' ? partWishes[step.role].add : ['Збалансуй доріжки', 'Balance the tracks']);
  const list: Wish[] = [...add, ...own, ...steps, ['Виміряй гучність', 'Measure the loudness'], ['Що є в цій пісні?', 'What is in this song?']];
  return list.filter(([uk], i) => list.findIndex(w => w[0] === uk) === i).slice(0, 4);
}
