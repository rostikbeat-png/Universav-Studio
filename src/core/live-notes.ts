type PlayedNote = Pick<import('./project.d.ts').Note, 'n' | 's' | 'd' | 'v'>;
type NoteTrack = Pick<import('./project.d.ts').Track, 'kind' | 'inst'>;
type Span = { start: number; bars: number };

// Two rows of the computer keyboard as a piano. Physical keys, so every layout plays the same.
export const PIANO_KEYS: Readonly<Record<string, number>> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18,
};
export const OCTAVE_KEYS: Readonly<Record<string, number>> = { KeyZ: -1, KeyX: 1 };
export const clampOctave = (octave: number) => Math.min(8, Math.max(0, octave));

// Basses begin at C2. So do drums: their kick, snare and hats are at 36, 38, 39, 42 and 46.
export const startOctave = (t: NoteTrack) => t.inst === 'drum' || t.kind === 1 ? 2 : 4;

export function keyPitch(code: string, octave: number) {
  if (!Object.hasOwn(PIANO_KEYS, code)) return null;
  const n = 12 * (octave + 1) + PIANO_KEYS[code];
  return n >= 0 && n <= 127 ? n : null;
}

export type MidiEvent = { type: 'on'; n: number; v: number } | { type: 'off'; n: number } |
  { type: 'pedal'; down: boolean } | { type: 'silence' };

// The channel is ignored: one player, one selected track.
export function midiEvent(data: ArrayLike<number> | null | undefined): MidiEvent | null {
  if (!data?.length) return null;
  const kind = data[0] & 0xf0, a = data[1] & 127, b = data[2] & 127;
  if (kind === 0x90 && b) return { type: 'on', n: a, v: b / 127 };
  if (kind === 0x90 || kind === 0x80) return { type: 'off', n: a };
  if (kind === 0xb0 && a === 64) return { type: 'pedal', down: b >= 64 };
  if (kind === 0xb0 && (a === 120 || a === 123)) return { type: 'silence' };
  return null;
}

// Knows what sounds now. Every start gets exactly one end, also when a key, the pedal or a device disappears.
export function createHeldNotes<Voice>(io: {
  start(n: number, v: number, time: number): Voice;
  end(voice: Voice, time: number): void;
}, limit = 32) {
  const notes = new Map<string, { source: string; voice: Voice; released: boolean }>();
  const pedals = new Set<string>();
  function end(key: string, time: number) {
    const note = notes.get(key);
    if (!note) return;
    notes.delete(key);
    io.end(note.voice, time);
  }
  return {
    get size() { return notes.size; },
    on(source: string, n: number, v: number, time: number) {
      const key = source + '|' + n;
      end(key, time);
      if (notes.size >= limit) end(notes.keys().next().value!, time);
      notes.set(key, { source, voice: io.start(n, v, time), released: false });
    },
    off(source: string, n: number, time: number) {
      const key = source + '|' + n, note = notes.get(key);
      if (note && pedals.has(source)) note.released = true;
      else end(key, time);
    },
    pedal(source: string, down: boolean, time: number) {
      if (down) { pedals.add(source); return; }
      pedals.delete(source);
      for (const [key, note] of [...notes]) if (note.source === source && note.released) end(key, time);
    },
    // Without a source everything stops.
    clear(time: number, source?: string) {
      for (const [key, note] of [...notes]) if (source === undefined || note.source === source) end(key, time);
      if (source === undefined) pedals.clear();
      else pedals.delete(source);
    },
  };
}

// Where a take lies. `base` is the moment, in seconds, when the player hears the position `from`.
// Positions and lengths are sixteenth notes. `cycle` is the start of the loop, null without a loop.
export interface TakeTime {
  base: number; step: number; from: number; end: number; cycle: number | null; grid: number; swing: number;
}
export type TakeNote = PlayedNote & { lap: number };

const SHORTEST = .125;
// A first note played a little before the beat belongs to it. Everything earlier was the count-in.
const EARLY = 2;
// So does a note just before a loop begins again.
const NEXT_LAP = .25;

// Playback moves odd sixteenths by the swing, so the player hears the grid there.
export function toGrid(s: number, grid: number, swing: number) {
  const near = Math.round(s / grid);
  const heard = (g: number) => g + (Number.isInteger(g) && g % 2 ? swing : 0);
  return [near - 1, near, near + 1].map(i => i * grid).filter(g => g >= 0)
    .reduce((best, g) => Math.abs(heard(g) - s) < Math.abs(heard(best) - s) ? g : best);
}

export function takeNote(played: { n: number; v: number; start: number; end: number }, t: TakeTime): TakeNote | null {
  const raw = t.from + (played.start - t.base) / t.step, stop = t.from + (played.end - t.base) / t.step;
  if (raw < t.from - EARLY || stop <= t.from) return null;
  let s = Math.max(t.from, raw), lap = 0;
  const d = Math.max(SHORTEST, stop - s);
  if (t.cycle !== null && s >= t.end - NEXT_LAP) {
    const over = s - t.end, span = t.end - t.cycle;
    lap = 1 + Math.max(0, Math.floor(over / span));
    s = Math.max(t.cycle, t.cycle + over - (lap - 1) * span);
    if (s >= t.end - NEXT_LAP) { s = t.cycle; lap++; }
  }
  if (t.grid) {
    s = toGrid(s, t.grid, t.swing);
    if (s >= t.end) {
      if (t.cycle === null) s -= t.grid;
      else { s = t.cycle; lap++; }
    }
  } else {
    s = Math.round(s * 1000) / 1000;
    // A whole odd position would be moved by the swing. This one was played, not placed.
    if (t.swing && Number.isInteger(s) && s % 2) s -= .001;
  }
  if (s >= t.end) return null;
  return { n: played.n, v: Math.min(1, Math.max(1 / 127, played.v)), s, d: Math.round(Math.min(d, t.end - s) * 1000) / 1000 || SHORTEST, lap };
}

const same = (a: PlayedNote, b: PlayedNote) => a.n === b.n && Math.abs(a.s - b.s) < .02;

// Overdub: the old notes stay. A repeated note on the same place replaces the earlier one instead of doubling it.
export function mergeTake<N extends PlayedNote>(old: readonly N[], take: readonly TakeNote[]): (N | PlayedNote)[] {
  const fresh = take.filter((note, i) => !take.slice(i + 1).some(later => same(note, later)))
    .map(({ n, s, d, v }) => ({ n, s, d, v }));
  return [...old.filter(note => !fresh.some(next => same(note, next))), ...fresh];
}

// One take is one clip: bars of the take that no clip covers yet become clips, at most one per section.
export function takeRegions(clips: readonly Span[], sections: readonly Span[], take: readonly PlayedNote[]): Span[] {
  if (!take.length) return [...clips];
  const first = Math.floor(Math.min(...take.map(n => n.s)) / 16), last = Math.floor(Math.max(...take.map(n => n.s)) / 16);
  const covered = (bar: number) => clips.some(r => bar >= r.start && bar < r.start + r.bars);
  const added: Span[] = [];
  for (const z of sections) {
    let open: Span | null = null;
    for (let bar = Math.max(first, z.start); bar <= Math.min(last, z.start + z.bars - 1); bar++) {
      if (covered(bar)) { open = null; continue; }
      if (open) open.bars++;
      else added.push(open = { start: bar, bars: 1 });
    }
  }
  const played = added.filter(r => take.some(n => n.s >= r.start * 16 && n.s < (r.start + r.bars) * 16));
  return [...clips, ...played].sort((a, b) => a.start - b.start);
}

// Beats left before the take. 0 = it runs.
export const beatsLeft = (base: number, step: number, beats: number, now: number) =>
  Math.min(beats, Math.max(0, Math.ceil((base - now) / (4 * step))));

const TAP_PAUSE = 2000;
export const tapsWith = (taps: readonly number[], now: number) =>
  [...(taps.length && now - taps[taps.length - 1] < TAP_PAUSE ? taps : []), now].slice(-9);

// The middle interval, so one uneven tap changes little. Null until there is something to count.
export function tapTempo(taps: readonly number[]) {
  if (taps.length < 3) return null;
  const gaps = taps.slice(1).map((t, i) => t - taps[i]).sort((a, b) => a - b), half = gaps.length >> 1;
  const gap = gaps.length % 2 ? gaps[half] : (gaps[half - 1] + gaps[half]) / 2;
  const bpm = Math.round(60000 / gap);
  return bpm >= 40 && bpm <= 240 ? bpm : null;
}
