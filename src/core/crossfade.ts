type FadeNote = import('./project.d.ts').Note;

// Crossfades of audio clips. A clip with `cross: true` that starts inside an earlier clip of its track
// fades in while the earlier one fades out, with equal power. The length is the overlap itself, so it
// follows later edits. Without the flag two overlapping clips simply sound together, as in older projects.
export interface ClipFade { crossIn?: number; crossOut?: number }

const EPS = 1e-3;
const endOf = (n: FadeNote) => n.s + n.d;
const overlap = (a: FadeNote, b: FadeNote) => Math.min(endOf(a), endOf(b)) - Math.max(a.s, b.s);

// Clip `b` starts inside `a` and goes on after it. A clip that lies completely inside another one does not
// lead from one sound to the other, so it is no crossfade.
const leads = (a: FadeNote, b: FadeNote) => b.s > a.s + EPS && b.s < endOf(a) - EPS && endOf(b) > endOf(a) + EPS;

// Fade lengths in steps for the clips that have one. Undefined for a track without crossfades.
export function clipFades(notes: readonly FadeNote[]): Map<FadeNote, ClipFade> | undefined {
  if (!notes.some(n => n.cross)) return;
  const fades = new Map<FadeNote, ClipFade>();
  const clips = notes.filter(n => n.src && !n.muted).sort((a, b) => a.s - b.s);
  clips.forEach((b, i) => {
    if (!b.cross) return;
    // The nearest clip before it. An earlier one that still sounds is the third in the same place: leave it alone.
    const a = clips.slice(0, i).findLast(n => leads(n, b));
    if (!a || fades.get(a)?.crossOut) return;
    const length = endOf(a) - b.s;
    fades.set(a, { ...fades.get(a), crossOut: length });
    fades.set(b, { ...fades.get(b), crossIn: length });
  });
  return fades.size ? fades : undefined;
}

// May a clip be at `s` (with the length `d`)? 'free': no overlap. 'cross': the overlaps become crossfades.
// 'blocked': it would cover another clip or be covered, or three clips would sound at once.
// `clip` itself is left out of the comparison; for a copy pass `copy` = true, then it counts too.
export function clipPlacement(notes: readonly FadeNote[], clip: FadeNote, s: number, d = clip.d, copy = false): 'free' | 'cross' | 'blocked' {
  const moved = { ...clip, s, d };
  const near = notes.filter(n => (copy || n !== clip) && overlap(n, moved) > EPS);
  if (!near.length) return 'free';
  const before = near.filter(n => leads(n, moved)), after = near.filter(n => leads(moved, n));
  if (before.length > 1 || after.length > 1 || before.length + after.length < near.length) return 'blocked';
  // Fading in must end before fading out begins.
  if (before.length && after.length && endOf(before[0]) > after[0].s + EPS) return 'blocked';
  // The neighbour can be in a crossfade already.
  for (const [n, from, end] of [...before.map(n => [n, s, endOf(n)] as const), ...after.map(n => [n, n.s, s + d] as const)])
    if (notes.some(m => m !== n && (copy || m !== clip) && Math.min(endOf(m), end) - Math.max(m.s, from) > EPS)) return 'blocked';
  return 'cross';
}

// Call it inside the edit, after a clip was moved, added or resized. Sets the flag of the overlaps of this
// clip and removes a flag that has no overlap any more. Overlaps between other clips stay as they are.
export function markCrossfades(notes: readonly FadeNote[], clip: FadeNote) {
  for (const n of notes) if (n !== clip && leads(clip, n)) n.cross = true;
  if (notes.some(n => n !== clip && leads(n, clip))) clip.cross = true;
  for (const n of notes) if (n.cross && !notes.some(m => m !== n && leads(m, n))) delete n.cross;
}

// A clip and its fades in seconds, counted from the edges of the whole clip.
export interface FadedClip { length: number; fadeIn: number; fadeOut: number; crossIn?: number; crossOut?: number }

// How loud a clip is, from 0 to 1, `t` seconds after its start. A fade is a straight line, a crossfade keeps the power.
export function clipLevel({ length, fadeIn, fadeOut, crossIn, crossOut }: FadedClip) {
  const sine = (x: number, curved: boolean) => { const v = Math.max(0, Math.min(1, x)); return curved ? Math.sin(v * Math.PI / 2) : v; };
  return (t: number) => sine(t / (crossIn ?? fadeIn), crossIn !== undefined) * sine((length - t) / (crossOut ?? fadeOut), crossOut !== undefined);
}

const PIECES = 32;
export interface FadePoint { t: number; g: number }

// The level of a clip in seconds from `offset` on: straight lines between the points. `dur` is what remains
// of the clip after `offset`.
export function crossEnvelope(clip: FadedClip, offset: number, dur: number): FadePoint[] {
  const { length, crossIn, crossOut } = clip, whole = Math.min(length, offset + dur), at = clipLevel(clip);
  const fadeIn = crossIn ?? clip.fadeIn, fadeOut = crossOut ?? clip.fadeOut, out = length - fadeOut;
  // Starting or stopping in the middle must not click.
  const soft = Math.min(.003, dur / 4), from = at(offset) > .001 ? offset + soft : offset, to = at(whole) > .001 ? whole - soft : whole;
  const times = new Set<number>([from, fadeIn, out, to]);
  for (let k = 1; k < PIECES; k++) {
    if (crossIn) times.add(fadeIn * k / PIECES);
    if (crossOut) times.add(out + fadeOut * k / PIECES);
  }
  const points = [...times].filter(t => t >= from && t <= to).sort((a, b) => a - b).map(t => ({ t: t - offset, g: at(t) }));
  if (from > offset) points.unshift({ t: 0, g: 0 });
  if (to < whole) points.push({ t: whole - offset, g: 0 });
  return points;
}
