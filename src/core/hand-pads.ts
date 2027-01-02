import { mid } from './music-theory.ts';
import type { TakeNote } from './live-notes.ts';
import type { Project } from './project.d.ts';

// Six pads for somebody who does not play an instrument: every touch fits the key of the song. The bass and the chords
// follow four bars of harmony, so the same pad gives the right notes in each of them.
export type HandPad = 'kick' | 'snare' | 'hat' | 'bass' | 'chord' | 'melody';
export const handPads: readonly { id: HandPad; kind: number; drum: boolean }[] = [
  { id: 'kick', kind: 0, drum: true }, { id: 'snare', kind: 0, drum: true }, { id: 'hat', kind: 0, drum: true },
  { id: 'bass', kind: 1, drum: false }, { id: 'chord', kind: 2, drum: false }, { id: 'melody', kind: 3, drum: false },
];
export const PAD_BARS = 4;

const drums = { kick: 36, snare: 38, hat: 42 };
// Degrees of the scale: the chords of the four bars, five notes that never clash with them, and a way over these five.
const chords = { major: [0, 4, 5, 3], minor: [0, 5, 2, 6] };
const five = { major: [0, 1, 2, 4, 5], minor: [0, 2, 3, 4, 6] };
const walk = [2, 3, 4, 3, 2, 1, 0, 1];
// The same note in the octave that begins at `low`.
const fold = (n: number, low: number) => low + (n - low + 120) % 12;

// `turn` counts the touches of the melody pad: each one goes a step further.
export function padPitches(id: HandPad, tone: Pick<Project, 'key' | 'mode'>, bar: number, turn: number): number[] {
  if (id === 'kick' || id === 'snare' || id === 'hat') return [drums[id]];
  const degree = chords[tone.mode][bar % 4];
  if (id === 'bass') return [fold(mid(tone, degree), 31)];
  if (id === 'chord') return [0, 2, 4].map(step => fold(mid(tone, degree + step), 55)).sort((a, b) => a - b);
  return [mid(tone, five[tone.mode][walk[turn % walk.length]], tone.key > 5 ? 60 : 72)];
}

// Puts a played note into the loop. A short touch of a drum has no length, a short touch of a key is still a note. The
// same note on the same place counts once.
export function padTake<N extends TakeNote>(notes: N[], note: N, drum: boolean, end: number) {
  const d = drum ? 1 : Math.min(end - note.s, Math.max(2, Math.round(note.d))), at = notes.findIndex(n => n.n === note.n && n.s === note.s);
  if (at >= 0) notes.splice(at, 1);
  notes.push({ ...note, d });
}
