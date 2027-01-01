// The picture of a sound. A sound has millions of samples and a clip a few hundred pixels, so every sample is read once,
// into tables: the lowest and the highest value of each BLOCK samples, then of twice as many, and so on. A picture takes
// the table with one or two columns for a pixel, so a whole song costs the same as one hit and no peak is missed.
const BLOCK = 64, SMALLEST = 128;
// Columns of one path. The browser skips the paths that are not on the screen.
const PIECE = 512;
// A picture is as high as from -HALF to HALF, the loudest sample reaches 127. THIN keeps silence visible as a line.
const HALF = 136, THIN = 3;
const FADE_POINTS = 16;

interface WaveTable { low: Int8Array; high: Int8Array }
export type WaveShape = WaveTable[];
export interface WavePicture { box: string; wave: string[]; fades: { shade: string; curve: string }[] }

// The level of a clip at a place from 0 to 1 of its width. The sound ends at `end`, the fades take `fadeIn` and `fadeOut`
// of the width and get a curve. Zero for a fade that is too short to be seen.
export interface WaveLevel { at(part: number): number; end: number; fadeIn: number; fadeOut: number }

const small = (value: number) => Math.max(-127, Math.min(127, Math.round(127 * value))) || 0;

export function waveShape(channels: readonly Float32Array[]): WaveShape {
  const length = channels[0]?.length ?? 0, size = Math.ceil(length / BLOCK);
  let low = new Int8Array(size).fill(127), high = new Int8Array(size).fill(-127);
  for (const samples of channels) for (let i = 0; i < size; i++) {
    const from = i * BLOCK, to = Math.min(length, from + BLOCK);
    let lo = samples[from], hi = lo;
    for (let k = from + 1; k < to; k++) {
      const v = samples[k];
      if (v < lo) lo = v;
      else if (v > hi) hi = v;
    }
    low[i] = Math.min(low[i], small(lo));
    high[i] = Math.max(high[i], small(hi));
  }
  const tables = [{ low, high }];
  while (low.length > SMALLEST) {
    const from = tables[tables.length - 1], half = Math.ceil(low.length / 2);
    low = new Int8Array(half);
    high = new Int8Array(half);
    for (let i = 0; i < half; i++) {
      const a = 2 * i, b = Math.min(a + 1, from.low.length - 1);
      low[i] = Math.min(from.low[a], from.low[b]);
      high[i] = Math.max(from.high[a], from.high[b]);
    }
    tables.push({ low, high });
  }
  return tables;
}

// The table for a picture `pixels` wide of the first `samples` samples of a sound: the smallest with a column for every pixel.
export function waveTable(shape: WaveShape, samples: number, pixels: number) {
  let table = 0;
  while (table + 1 < shape.length && samples / (BLOCK * 2 ** (table + 1)) >= pixels) table++;
  return table;
}

// Lines through `values` from one column to another, each relative to the one before. A level stretch is one line.
function through(values: readonly number[], from: number, to: number) {
  const step = from < to ? 1 : -1;
  let path = '', run = 0;
  for (let i = from; i !== to; i += step) {
    const change = values[i + step] - values[i];
    run += 2 * step;
    if (!change && i + step !== to && values[i + 2 * step] === values[i]) continue;
    path += (path ? ' ' : 'l') + run + ' ' + change;
    run = 0;
  }
  return path;
}

// `samples` can be more than the sound has: the rest of the picture is empty, as the rest of the clip is silent.
export function wavePicture(shape: WaveShape, samples: number, table: number, level?: WaveLevel): WavePicture {
  const { low, high } = shape[table], columns = samples / (BLOCK * 2 ** table), width = Math.round(2000 * columns) / 1000;
  const count = Math.min(low.length, Math.ceil(columns)), tops: number[] = [], ends: number[] = [];
  for (let i = 0; i < count; i++) {
    const gain = level ? level.at((i + .5) / columns) : 1;
    let top = Math.round(high[i] * gain), end = Math.round(low[i] * gain);
    if (top - end < THIN) { top = Math.ceil((top + end + THIN) / 2); end = top - THIN; }
    tops.push(-top);
    ends.push(-end);
  }
  const wave: string[] = [];
  for (let from = 0; from < count; from += PIECE) {
    // A piece goes one column into the next one. Two edges that only touch would show a thin gap.
    const to = Math.min(count - 1, from + PIECE);
    wave.push(`M${2 * from} ${tops[from]}h1${through(tops, from, to)}h1V${ends[to]}h-1${through(ends, to, from)}h-1z`);
    if (to === count - 1) break;
  }
  const fades: WavePicture['fades'] = [];
  if (level) for (const [from, length] of [[0, level.fadeIn], [level.end - level.fadeOut, level.fadeOut]]) {
    if (!length) continue;
    const points = Array.from({ length: FADE_POINTS + 1 }, (_, k) => {
      const part = from + length * k / FADE_POINTS;
      return Math.round(width * part) + ' ' + Math.round(HALF - 2 * HALF * level.at(part));
    });
    const curve = 'M' + points.join('L');
    fades.push({ curve, shade: `${curve}V-${HALF}H${points[0].split(' ')[0]}z` });
  }
  return { box: `0 -${HALF} ${width} ${2 * HALF}`, wave, fades };
}
