import { signalAnalysis } from './signal-analysis.ts';

type ToneBuffer = Pick<import('./audio-buffer.ts').PcmBuffer, 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

// The bands of the eight band equalizer of the studio (effect `eq8`).
export const toneBandsHz = [60, 120, 250, 500, 1000, 2000, 4000, 8000];
const EDGES = [20, 85, 177, 354, 707, 1414, 2828, 5657, 16000];
const SIZE = 8192, WINDOWS = 240;
export const EMPTY_BAND = -60;

// Share of every band in the whole signal, in dB. Taken from windows spread over the length, so a long song
// costs no more than a short one. Null for silence.
export function toneBands(b: ToneBuffer): number[] | null {
  const power = Array<number>(8).fill(0), channels = Math.min(2, b.numberOfChannels);
  const last = Math.max(0, b.length - SIZE), count = Math.min(WINDOWS, 1 + Math.floor(last / SIZE));
  for (let c = 0; c < channels; c++) {
    const data = b.getChannelData(c);
    for (let w = 0; w < count; w++) {
      const spectrum = signalAnalysis.fft(data, count > 1 ? Math.round(last * w / (count - 1)) : 0, SIZE);
      let band = 0;
      for (let i = 1; i < spectrum.length; i++) {
        const hz = i * b.sampleRate / SIZE;
        if (hz < EDGES[0]) continue;
        while (band < 8 && hz >= EDGES[band + 1]) band++;
        if (band > 7) break;
        power[band] += spectrum[i];
      }
    }
  }
  const total = power.reduce((x, y) => x + y, 0);
  return total > 1e-9 ? power.map(p => Math.round(Math.max(EMPTY_BAND, 10 * Math.log10(p / total)) * 10) / 10) : null;
}

export const mixGenres = ['hiphop', 'lofi', 'pop', 'electronic', 'rock', 'cinematic'] as const;
export type MixGenre = typeof mixGenres[number];
// The genre of each project style, in the order of styleNames.
const styleGenres: MixGenre[] = ['hiphop', 'hiphop', 'hiphop', 'hiphop', 'lofi', 'lofi', 'pop', 'cinematic',
  'electronic', 'electronic', 'electronic', 'rock', 'pop', 'pop', 'cinematic'];
export const styleGenre = (style: number) => styleGenres[style] ?? 'pop';

// Usual balance of the bands, in dB. Our own estimates, not measurements of any record: a level line up to
// 150 Hz, then about 2 dB less per octave, as in most popular music, and the habits of each genre.
const base = [0, 0, -2.5, -4.5, -6.5, -8.5, -11, -14];
const habits: Record<MixGenre, number[]> = {
  hiphop: [3, 1, -1, -1, -.5, 0, .5, .5],
  lofi: [0, 1.5, 1.5, 1, 0, -1.5, -3.5, -5],
  pop: [0, 0, 0, 0, .5, .5, .5, 1],
  electronic: [2.5, .5, -1, -1, 0, .5, 1, 1.5],
  rock: [-3, 0, 1, 1.5, 1.5, 1.5, 1, 0],
  cinematic: [-1, 0, 1, .5, 0, -1, -2, -2.5],
};
export const genreCurve = (genre: MixGenre) => base.map((v, i) => v + habits[genre][i]);

// A band this quiet has nothing to lift, only noise.
const NOTHING = -45;
const LIMIT = 5;

// Gains of the eight bands that move a signal towards a curve. `amount` is the part of the way, 0 to 1.
// Neighbours are averaged, so the result stays a broad correction and not a copy of every bump.
export function matchGains(measured: readonly number[], target: readonly number[], amount: number) {
  const used = measured.map((v, i) => v > NOTHING && target[i] > NOTHING);
  const both = used.filter(Boolean).length;
  if (both < 2) return Array<number>(8).fill(0);
  const gap = measured.map((v, i) => used[i] ? target[i] - v : 0);
  const middle = gap.reduce((a, v) => a + v, 0) / both;
  const even = gap.map((v, i) => used[i] ? v - middle : 0);
  const soft = even.map((v, i) => {
    const near = [i - 1, i + 1].filter(k => used[k]).map(k => even[k]);
    return near.length ? v * .6 + .4 * near.reduce((a, b) => a + b, 0) / near.length : v;
  });
  return soft.map((v, i) => used[i] ? Math.round(Math.min(LIMIT, Math.max(-LIMIT, v * amount)) * 10) / 10 || 0 : 0);
}
export const audibleGains = (gains: readonly number[]) => gains.some(g => Math.abs(g) >= .3);
