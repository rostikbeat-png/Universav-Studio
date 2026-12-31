import { cleanCurve, cleanMixCurves, isCurve, isMixCurves, type CurvePoint, type MixCurves } from './automation.ts';

// What the rack effects have besides `id`, `v` and `on`. `v` is the main amount of every effect.
// `set` holds the other numbers by name, `source` the link of another track, `curve` the automation of `v`.
export interface RackEffect {
  id: string; v: number; on: boolean; gains?: number[]; smooth?: boolean;
  set?: Record<string, number>; source?: string; curve?: CurvePoint[];
}
export interface EffectNumber { min: number; max: number; value: number; step: number }

export const effectIds = ['eq8', 'highpass', 'lowpass', 'eq', 'comp', 'drive', 'crush', 'chorus', 'flanger', 'phaser', 'delay',
  'verb', 'limit', 'duck', 'deess', 'denoise', 'filter', 'util', 'double'];

// Ranges of `v` that are not 0 to 1. The gain of `util` is a factor like the faders: 1 leaves the level alone.
const amounts: Record<string, [number, number]> = { eq: [-12, 12], limit: [.05, 1], util: [0, 2] };
export const amountRange = (id: string): readonly [number, number] => amounts[id] ?? [0, 1];
// A new effect starts with these amounts, the older ones keep theirs in addEffect().
const firstAmount: Record<string, number> = { duck: .7, deess: .5, denoise: .7, filter: .7, util: 1, double: .4 };

const number = (min: number, max: number, value: number, step: number): EffectNumber => ({ min, max, value, step });
export const effectNumbers: Record<string, Record<string, EffectNumber>> = {
  // Seconds until the level is back.
  duck: { release: number(.05, 2, .25, .01) },
  // Hz where the hissing band begins.
  deess: { freq: number(3000, 12000, 6000, 100) },
  // dBFS below which the track becomes quieter, seconds until it is quiet.
  denoise: { threshold: number(-70, -20, -45, 1), release: number(.05, 2, .25, .01) },
  // 0 low-pass, 1 high-pass, 2 band-pass; resonance 0 to 1.
  filter: { type: number(0, 2, 0, 1), res: number(0, 1, .15, .01) },
  // Stereo width as a factor, Hz below which the sound is mono (0 = off).
  util: { width: number(0, 2, 1, .01), mono: number(0, 300, 0, 5) },
  // Milliseconds between the voice and its doubles.
  double: { time: number(5, 40, 16, 1) },
};
export const effectNumber = (f: { id: string; set?: Record<string, number> }, name: string) =>
  f.set?.[name] ?? effectNumbers[f.id][name].value;

export function newEffect(id: string): RackEffect {
  const numbers = effectNumbers[id];
  return { id, v: firstAmount[id] ?? (id === 'eq' ? 2 : .28), on: true,
    ...(numbers ? { set: Object.fromEntries(Object.entries(numbers).map(([k, n]) => [k, n.value])) } : {}) };
}

export const isMoving = (f: { curve?: readonly CurvePoint[] }) => !!f.curve?.length;
// These work at zero too, the others are not in the signal path then. With a curve every effect stays in it.
const works = new Set(['limit', 'eq8', 'highpass', 'lowpass', 'filter', 'util']);
export const inPath = (f: { id: string; v: number; on?: boolean; curve?: readonly CurvePoint[] }) =>
  !!f.on && (!!f.v || works.has(f.id) || isMoving(f));

// The amount that stays when there is no curve. `v` of the 8-band equalizer was never used: its bands work in full.
export const restAmount = (f: { id: string; v: number }) => f.id === 'eq8' ? 1 : f.v;

const linkName = /^[a-z0-9]{1,24}$/;
export const isLink = (value: unknown): value is string => typeof value === 'string' && linkName.test(value);

// Exact check of the new fields for the server. The older fields are checked there.
export function validEffectFields(f: Record<string, unknown>) {
  const id = String(f.id), numbers = effectNumbers[id];
  const set = f.set as Record<string, unknown> | undefined;
  return (set === undefined || !!numbers && !!set && typeof set === 'object' && !Array.isArray(set) &&
      Object.entries(set).every(([k, n]) => Object.hasOwn(numbers, k) && typeof n === 'number' && n >= numbers[k].min && n <= numbers[k].max)) &&
    (f.source === undefined || id === 'duck' && isLink(f.source)) &&
    (f.curve === undefined || isCurve(f.curve, ...amountRange(id)));
}
export const validStripFields = (t: Record<string, unknown>) =>
  (t.curves === undefined || isMixCurves(t.curves)) && (t.link === undefined || isLink(t.link));

// The new fields of an effect from a file, limited to their ranges. Nothing is added that the file does not have.
export function readEffectFields(f: Record<string, unknown>) {
  const out: Pick<RackEffect, 'set' | 'source' | 'curve'> = {}, numbers = effectNumbers[String(f.id)];
  if (numbers && f.set && typeof f.set === 'object') {
    const set = Object.entries(numbers).flatMap(([k, n]) => {
      const value = Number((f.set as Record<string, unknown>)[k]);
      return Object.hasOwn(f.set as object, k) && Number.isFinite(value) ? [[k, Math.max(n.min, Math.min(n.max, value))]] : [];
    });
    if (set.length) out.set = Object.fromEntries(set);
  }
  if (f.id === 'duck' && isLink(f.source)) out.source = f.source;
  const curve = cleanCurve(f.curve, ...amountRange(String(f.id)));
  if (curve) out.curve = curve;
  return out;
}
export function readStripFields(t: { curves?: unknown; link?: unknown }) {
  const curves = cleanMixCurves(t.curves);
  if (curves) t.curves = curves; else delete t.curves;
  if (t.link !== undefined && !isLink(t.link)) delete t.link;
}

type LinkTrack = { link?: string; rack: { source?: string }[]; curves?: MixCurves };
type LinkSong = { tracks: LinkTrack[]; master?: { rack: { source?: string }[] } };

// A sidechain names its source by the `link` of that track, not by its number, so the track can move.
// Called after every edit: a copied track must not take over the link of the original, and a sidechain
// whose source was deleted has no source, it never moves on to another track.
export function tidyLinks(x: LinkSong) {
  const racks = [...x.tracks, ...(x.master ? [x.master] : [])];
  const used = new Set(racks.flatMap(t => t.rack.flatMap(f => f.source ?? [])));
  if (!used.size && !x.tracks.some(t => t.link !== undefined)) return;
  const known = new Set<string>();
  for (const t of x.tracks) {
    if (t.link === undefined) continue;
    if (known.has(t.link) || !used.has(t.link)) delete t.link;
    else known.add(t.link);
  }
  racks.forEach((t, i) => {
    for (const f of t.rack)
      if (f.source !== undefined && (!known.has(f.source) || x.tracks[i] && x.tracks[i].link === f.source)) delete f.source;
  });
}

// The track that a sidechain listens to, or -1.
export const sourceTrack = (x: { tracks: readonly { link?: string }[] }, f: { source?: string }) =>
  f.source === undefined ? -1 : x.tracks.findIndex(t => t.link === f.source);
