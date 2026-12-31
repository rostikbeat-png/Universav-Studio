import type { MixGenre } from './tone-match.ts';

// Levels, pan, equalizer, compression and space of every track from its measured signal. Fixed rules, no model.
type MixTrack = import('./project.d.ts').Track;
type Effect = MixTrack['rack'][number];

export const mixRoles = ['drums', 'percussion', 'bass', 'vocal', 'backing', 'melody', 'chords', 'pad', 'other'] as const;
export type MixRole = typeof mixRoles[number];
export const mixSpaces = ['dry', 'room', 'plate', 'hall'] as const;
export type MixSpace = typeof mixSpaces[number];

// The name says more than the kind of the track: files and new tracks all get the same kind.
const words: [MixRole, RegExp][] = [
  ['backing', /бек|підспів|дубл|хор(?!о)|back|harmon|double|choir|adlib/i],
  ['vocal', /вокал|голос|спів|(^|\s)реп|vocal|vox|voice|\bsing|\brap/i],
  ['bass', /бас|bass|808|sub/i],
  ['percussion', /перк|шейкер|хет|тарілк|бубон|perc|shaker|hat|cymbal|clap|conga|tamb/i],
  ['drums', /бараб|ударн|бочк|малий|драм|drum|kick|snare|beat|kit|loop/i],
  ['pad', /атмосф|струн|пад|фон|pad|atmos|string|ambien|drone/i],
  ['chords', /акорд|піан|клавіш|гітар|орган|chord|piano|keys|guitar|rhodes|organ/i],
  ['melody', /мелод|соло|лід|наспів|флейт|скрипк|melod|lead|solo|pluck|hook|synth|arp|flute|bell/i],
  ['other', /ефект|шум|перех|fx|riser|noise|sweep|impact/i],
];
const kinds: MixRole[] = ['drums', 'bass', 'chords', 'melody', 'pad', 'percussion', 'vocal', 'other'];
export function guessRole(t: Pick<MixTrack, 'name' | 'kind' | 'inst'>): MixRole {
  const named = words.find(([, test]) => test.test(t.name))?.[0];
  if (t.inst === 'drum') return named === 'percussion' || !named && t.kind === 5 ? 'percussion' : 'drums';
  return named ?? kinds[t.kind] ?? 'other';
}

// Loudness of the roles against each other in LU, and what a genre moves.
const loudness: Record<MixRole, number> = { drums: 0, vocal: 0, bass: -2, melody: -4, backing: -7, chords: -7, percussion: -8, pad: -10, other: -9 };
const genreLoudness: Record<MixGenre, Partial<Record<MixRole, number>>> = {
  hiphop: { bass: 1.5, chords: -1 },
  lofi: { drums: -2, chords: 2, percussion: -1 },
  pop: { vocal: 1 },
  electronic: { drums: 1, bass: 1, vocal: -1 },
  rock: { chords: 3, bass: -1, vocal: -.5 },
  cinematic: { drums: -4, pad: 5, melody: 1, chords: 1, bass: -1 },
};
// Several tracks of one role share its place.
export const roleLoudness = (role: MixRole, genre: MixGenre, count = 1) =>
  loudness[role] + (genreLoudness[genre][role] ?? 0) - 10 * Math.log10(Math.max(1, count));

// The studio has one reverb, so every track gets the same room. The choice sets how much of it each role takes.
const space: Record<MixSpace, Record<MixRole, number>> = {
  dry: { drums: 0, percussion: 0, bass: 0, vocal: 0, backing: 0, melody: 0, chords: 0, pad: 0, other: 0 },
  room: { drums: .06, percussion: .08, bass: 0, vocal: .09, backing: .12, melody: .1, chords: .1, pad: .12, other: .1 },
  plate: { drums: .1, percussion: .1, bass: 0, vocal: .2, backing: .24, melody: .16, chords: .12, pad: .16, other: .12 },
  hall: { drums: .08, percussion: .16, bass: 0, vocal: .2, backing: .32, melody: .28, chords: .26, pad: .4, other: .26 },
};
export const roleSpace = (role: MixRole, kind: MixSpace) => space[kind][role];

export interface PartSignal { lufs: number; peak: number; crest: number; bands: readonly number[] }
export type MixReason = 'rumble' | 'mud' | 'harsh' | 'dull' | 'voice';

// Below this a role has nothing but rumble.
const lowCut: Partial<Record<MixRole, number>> = { vocal: 85, backing: 120, melody: 110, chords: 100, pad: 130, percussion: 160, other: 90 };
const round = (v: number, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

// The cut and the bands of one track. `voice` is true when another track sings: chords make room for it.
export function partTone(role: MixRole, s: PartSignal, voice: boolean) {
  const b = s.bands, gains = Array<number>(8).fill(0), reasons: MixReason[] = [], hz = lowCut[role] ?? 0;
  const pitched = role !== 'drums' && role !== 'percussion' && role !== 'bass';
  // Only when there is something to remove, 1% of the signal or more.
  const highpass = hz && b[0] > -20 ? hz : 0;
  if (highpass) reasons.push('rumble');
  if (pitched && b[2] - (b[3] + b[4]) / 2 > 6) { gains[2] = -round(Math.min(4, (b[2] - (b[3] + b[4]) / 2 - 6) * .5 + 1.5), 1); reasons.push('mud'); }
  if (role !== 'bass' && b[6] - (b[4] + b[5]) / 2 > 4) { gains[6] = -round(Math.min(3, (b[6] - (b[4] + b[5]) / 2 - 4) * .5 + 1), 1); reasons.push('harsh'); }
  if ((role === 'vocal' || role === 'drums') && b[6] < -20 && b[6] > -40 && b[7] > -45) { gains[6] = 1.5; gains[7] = 2; reasons.push('dull'); }
  if (voice && (role === 'chords' || role === 'pad' || role === 'melody')) { gains[5] -= 1.5; reasons.push('voice'); }
  return { highpass, gains, reasons };
}

// Peaks far above the average are held back a little. The threshold of the effect is absolute (-10 - 24v dB),
// so it is set from the measured loudness: about 4 dB above it.
const mostPressure: Partial<Record<MixRole, [crest: number, most: number]>> = {
  vocal: [10, .4], backing: [10, .4], bass: [11, .35], drums: [15, .2], melody: [16, .2], chords: [16, .2],
};
export function partPressure(role: MixRole, s: PartSignal) {
  const [crest, most] = mostPressure[role] ?? [99, 0];
  return s.crest <= crest ? 0 : round(Math.min(most, Math.max(.1, (-14 - s.lufs) / 24)));
}

// What carries the song stays in the middle, the rest is spread in pairs.
const width: Partial<Record<MixRole, number>> = { percussion: .3, backing: .45, melody: .18, chords: .22, other: .3 };
export function partPans(roles: readonly MixRole[]) {
  const placed = new Map<MixRole, { side: number; count: number }>();
  return roles.map(role => {
    const most = width[role];
    if (!most) return 0;
    // Roles begin on alternate sides, so one pair of chords and melody already balances.
    const own = placed.get(role) ?? { side: placed.size % 2 ? 1 : -1, count: 0 };
    placed.set(role, own);
    const n = own.count++;
    return round((n % 2 ? -1 : 1) * own.side * Math.min(.7, most * (1 + Math.floor(n / 2))));
  });
}

// `auto` marks the cards of the automatic mix, so the next run replaces them. Cards of the user stay where they are.
const isAuto = (f: Effect) => f.auto === true;
export const ownRack = (rack: readonly Effect[]) => rack.filter(f => !isAuto(f)).map(f => ({ ...f }));
// `highpass` keeps its frequency as 20 * 1000 ** v.
const cutValue = (hz: number) => round(Math.log(hz / 20) / Math.log(1000), 3);

export function mixRack(own: readonly Effect[], tone: { highpass: number; gains: readonly number[] }, pressure: number, wet: number) {
  const rack: Effect[] = [];
  if (tone.highpass) rack.push({ id: 'highpass', v: cutValue(tone.highpass), on: true, auto: true });
  if (tone.gains.some(g => g)) rack.push({ id: 'eq8', v: 0, on: true, auto: true, gains: [...tone.gains] });
  // One compressor is enough.
  if (pressure && !own.some(f => f.id === 'comp' && f.on && f.v)) rack.push({ id: 'comp', v: pressure, on: true, auto: true });
  let left = wet;
  for (const f of own) {
    // A reverb that is already there takes the common amount instead of a second one behind it.
    if (f.id === 'verb' && f.on) { rack.push({ ...f, v: left }); left = 0; } else rack.push({ ...f });
  }
  if (left) rack.push({ id: 'verb', v: left, on: true, auto: true });
  return rack;
}

const START = -20;
const LOUDEST = 1.2, QUIETEST = .03;
// Parts in the background. A very quiet one must not pull the whole mix down: it stops at the highest fader.
const background: MixRole[] = ['percussion', 'backing', 'pad', 'other'];
export const faderDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-5));
export interface Leveled { role: MixRole; lufs: number; locked: boolean }

// Faders that bring every part to the place of its role. Locked tracks do not move: the others follow them.
// `lufs` is measured with the fader at 1, for a locked track with its own fader.
export function mixFaders(parts: readonly Leveled[], genre: MixGenre) {
  const count = (role: MixRole) => parts.filter(p => p.role === role).length;
  const place = parts.map(p => roleLoudness(p.role, genre, count(p.role)));
  const fixed = parts.map((p, i) => p.locked ? p.lufs - place[i] : NaN).filter(Number.isFinite).sort((a, b) => a - b);
  let anchor = fixed.length ? fixed[fixed.length >> 1] : START;
  if (!fixed.length) {
    const lead = parts.some(p => !background.includes(p.role));
    const highest = Math.max(...parts.map((p, i) => lead && background.includes(p.role) ? -Infinity : anchor + place[i] - p.lufs));
    anchor -= Math.max(0, highest - faderDb(LOUDEST));
  }
  return parts.map((p, i) => p.locked ? null : round(Math.min(fixed.length ? 1.35 : LOUDEST, Math.max(QUIETEST, 10 ** ((anchor + place[i] - p.lufs) / 20))), 3));
}

// Room for the master: peaks of the mix stay at or below -6 dBFS.
export const MIX_PEAK = -6;
export const headroomGain = (peak: number) => 10 ** (Math.min(0, MIX_PEAK - peak) / 20);

// The part of a track to measure: the window with the most sound. Positions are sixteenth notes.
export function busiestRange(notes: readonly { s: number; d: number; v: number; muted?: boolean }[], bars: number, window: number): [number, number] {
  const energy = Array<number>(bars).fill(0);
  for (const n of notes) {
    if (n.muted) continue;
    for (let bar = Math.floor(n.s / 16); bar < bars && bar * 16 < n.s + n.d; bar++)
      energy[bar] += n.v * n.v * (Math.min(n.s + n.d, bar * 16 + 16) - Math.max(n.s, bar * 16));
  }
  const length = Math.min(bars, Math.max(1, Math.floor(window)));
  let sum = energy.slice(0, length).reduce((a, v) => a + v, 0), best = sum, start = 0;
  for (let bar = length; bar < bars; bar++) {
    sum += energy[bar] - energy[bar - length];
    if (sum > best + 1e-9) { best = sum; start = bar - length + 1; }
  }
  return [start * 16, (start + length) * 16];
}
