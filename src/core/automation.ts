// Automation curves: points {s, v} with straight lines between them. `s` is a position in sixteenth notes.
// Before the first point the curve holds the first value, after the last point the last one. Two points at
// the same position are a jump. A curve belongs to a track, the master or one effect and is replaced as a
// whole: nobody changes the points of an existing list, so playback can keep what it calculated from it.
export interface CurvePoint { s: number; v: number }
export type Curve = readonly CurvePoint[];
export interface MixCurves { vol?: CurvePoint[]; pan?: CurvePoint[] }

export const curveLimits = { points: 2000, end: 8192, vol: [0, 1.5], pan: [-1, 1] } as const;
// A jump takes 3 ms, otherwise it clicks.
const JUMP = .003;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

// The value at a position. At a jump: the value after it, or before it with `left`.
export function curveAt(points: Curve, s: number, left = false) {
  let i = 0;
  while (i < points.length && (left ? points[i].s < s : points[i].s <= s)) i++;
  if (!i) return points[0].v;
  if (i === points.length) return points[i - 1].v;
  const a = points[i - 1], b = points[i];
  return b.s === a.s ? b.v : a.v + (b.v - a.v) * (s - a.s) / (b.s - a.s);
}

// Exact check for the server. An empty list is not a curve: then the field is left out.
export function isCurve(value: unknown, min: number, max: number): value is CurvePoint[] {
  if (!Array.isArray(value) || !value.length || value.length > curveLimits.points) return false;
  let last = 0;
  return value.every(p => {
    const ok = !!p && typeof p === 'object' && finite(p.s) && finite(p.v) && p.s >= last && p.s <= curveLimits.end &&
      p.v >= min && p.v <= max && Object.keys(p).length === 2;
    if (ok) last = p.s;
    return ok;
  });
}

// For files and editing: sorts, limits and drops what is not a point. Undefined when nothing is left.
export function cleanCurve(value: unknown, min: number, max: number): CurvePoint[] | undefined {
  if (!Array.isArray(value)) return;
  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
  const points = value.filter(p => !!p && typeof p === 'object' && finite(p.s) && finite(p.v))
    .map(p => ({ s: clamp(p.s, 0, curveLimits.end), v: clamp(p.v, min, max) }))
    .sort((a, b) => a.s - b.s).slice(0, curveLimits.points);
  return points.length ? points : undefined;
}

export function cleanMixCurves(value: unknown): MixCurves | undefined {
  if (!value || typeof value !== 'object') return;
  const { vol, pan } = value as Record<string, unknown>, out: MixCurves = {};
  const a = cleanCurve(vol, ...curveLimits.vol), b = cleanCurve(pan, ...curveLimits.pan);
  if (a) out.vol = a;
  if (b) out.pan = b;
  return a || b ? out : undefined;
}

export const isMixCurves = (value: unknown): value is MixCurves =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0 &&
  Object.entries(value).every(([k, v]) => k === 'vol' ? isCurve(v, ...curveLimits.vol) : k === 'pan' && isCurve(v, ...curveLimits.pan));

// ---------------------------------------------------------------- editing with sections

// The part between two positions, moved so that it starts at `to`. Both ends get a point.
function part(points: Curve, from: number, end: number, to: number): CurvePoint[] {
  return [
    { s: from, v: curveAt(points, from) },
    ...points.filter(p => p.s > from && p.s < end),
    { s: end, v: curveAt(points, end, true) },
  ].map(p => ({ s: p.s - from + to, v: p.v }));
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// Removes points that change nothing, but only at the given positions: they were added by a cut.
function tidy(points: CurvePoint[], seams: readonly number[]) {
  const out = [...points];
  for (let i = out.length - 1; i >= 0 && out.length > 1; i--) {
    const p = out[i], a = out[i - 1], b = out[i + 1];
    if (!seams.some(s => same(s, p.s))) continue;
    if (a && same(a.s, p.s) && same(a.v, p.v) || b && same(b.s, p.s) && same(b.v, p.v)) { out.splice(i, 1); continue; }
    // One point of a jump is needed, also when it lies on a line.
    if (a && same(a.s, p.s) || b && same(b.s, p.s)) continue;
    const flat = !a ? same(b.v, p.v) : !b ? same(a.v, p.v)
      : Math.abs(a.v + (b.v - a.v) * (p.s - a.s) / (b.s - a.s) - p.v) < 1e-9;
    if (flat) out.splice(i, 1);
  }
  return out;
}

// Puts parts of a curve one after another. `parts` are [from, end] of the old positions, `start` is where they begin.
export function joinCurve(points: Curve, parts: readonly (readonly [number, number])[], start = 0): CurvePoint[] {
  const out: CurvePoint[] = [], seams = [start];
  let at = start;
  for (const [from, end] of parts) {
    if (end <= from) continue;
    out.push(...part(points, from, end, at));
    seams.push(at += end - from);
  }
  return tidy(out, seams);
}

// Swaps [a, b) with [b, c). The rest of the curve stays, up to the end of the song. What sounds after
// the end belongs to the part that is last now.
export function swapCurve(points: Curve, a: number, b: number, c: number, songEnd: number) {
  return joinCurve(points, [[0, a], [b, c], [a, b], [c, Math.max(songEnd, points[points.length - 1].s)]]);
}

// New empty time: the value before it holds until the rest goes on.
export function openCurve(points: Curve, at: number, length: number): CurvePoint[] {
  const last = points[points.length - 1].s;
  if (at >= last || length <= 0) return [...points];
  const hold = curveAt(points, at, true), right = part(points, at, last, at + length);
  const left = at > 0 ? part(points, 0, at, 0) : [{ s: 0, v: hold }];
  return tidy([...left, { s: at + length, v: hold }, ...right], [0, at, at + length, last + length]);
}

export function cutCurve(points: Curve, end: number): CurvePoint[] {
  return points[points.length - 1].s <= end ? [...points] : joinCurve(points, [[0, end]]);
}

// Adds a copy of [from, to) at the end of the song.
export function repeatCurve(points: Curve, from: number, to: number, end: number): CurvePoint[] {
  return joinCurve(points, [[0, end], [from, to]]);
}

type Strip = { curves?: MixCurves; rack?: { curve?: CurvePoint[] }[] };
type CurveSong = { tracks: Strip[]; master?: Strip };

// Runs an edit over every curve of the song. A song without curves is not touched.
export function editCurves(x: CurveSong, edit: (points: Curve) => CurvePoint[]) {
  for (const strip of [...x.tracks, ...(x.master ? [x.master] : [])]) {
    if (strip.curves) for (const key of ['vol', 'pan'] as const)
      if (strip.curves[key]) strip.curves[key] = edit(strip.curves[key]);
    for (const f of strip.rack ?? []) if (f.curve) f.curve = edit(f.curve);
  }
}

// All curves with a setter, to calculate them before an edit and put them back after it.
export function heldCurves(x: CurveSong, edit: (points: Curve) => CurvePoint[]) {
  const kept: CurvePoint[][] = [];
  editCurves(x, points => { kept.push(edit(points)); return [...points]; });
  return () => { let i = 0; editCurves(x, () => kept[i++]); };
}

// ---------------------------------------------------------------- playback

export interface CurveLine { s: number; y: number }

// The curve in the units of an AudioParam. Straight lines stay straight when `map` is a straight line too,
// otherwise every line gets enough points in between: at most 1/48 of `range` from one to the next.
export function curveLine(points: Curve, stepSeconds: number, map: (v: number) => number, range = 0): CurveLine[] {
  const out: CurveLine[] = [];
  points.forEach((p, i) => {
    const next = points[i + 1], before = points[i - 1];
    let s = p.s;
    if (before && before.s === s) {
      const gap = JUMP / stepSeconds;
      s += next && next.s > s ? Math.min(gap, (next.s - s) / 2) : gap;
    }
    if (out.length && range && before) {
      const from = out[out.length - 1].s, pieces = Math.ceil(48 * Math.abs(p.v - before.v) / range);
      for (let k = 1; k < pieces; k++)
        out.push({ s: from + (s - from) * k / pieces, y: map(before.v + (p.v - before.v) * k / pieces) });
    }
    // Three points at one position: only the last one is heard.
    if (out.length && s < out[out.length - 1].s) s = out[out.length - 1].s;
    out.push({ s, y: map(p.v) });
  });
  return out;
}

export function lineAt(line: readonly CurveLine[], s: number) {
  let low = 0, high = line.length;
  while (low < high) { const mid = low + high >> 1; if (line[mid].s <= s) low = mid + 1; else high = mid; }
  if (!low) return line[0].y;
  if (low === line.length) return line[low - 1].y;
  const a = line[low - 1], b = line[low];
  return a.y + (b.y - a.y) * (s - a.s) / (b.s - a.s);
}

// What to schedule between two positions. Every window ends with the exact value, so it does not matter
// how playback divides the song: the parts join into the same lines as one window over all of it.
export function lineWindow(line: readonly CurveLine[], start: number, end: number): CurveLine[] {
  const out: CurveLine[] = [];
  for (const p of line) if (p.s > start && p.s < end) out.push(p);
  out.push({ s: end, y: lineAt(line, end) });
  return out;
}
