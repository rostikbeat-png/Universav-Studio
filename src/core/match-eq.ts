type Pcm = Pick<import('./audio-buffer.ts').PcmBuffer, 'sampleRate' | 'getChannelData' | 'numberOfChannels'>;

// The bands of the `eq8` effect, see graph() in audio.js.
export const eqBands = [60, 120, 250, 500, 1000, 2000, 4000, 8000];
const SIZE = 4096, FRAMES = 600, FLOOR = -90;

// In place, `re` and `im` hold SIZE values.
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const c = Math.cos(2 * Math.PI * k / size), s = -Math.sin(2 * Math.PI * k / size);
      for (let a = k; a < n; a += size) {
        const b = a + size / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}

// The average level of each band in dB over the first 150 seconds. Null for silence.
export function bandLevels(buf: Pcm): number[] | null {
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c).subarray(0, buf.sampleRate * 150));
  const length = channels[0].length, power = eqBands.map(() => 0);
  const hop = Math.max(SIZE / 2, Math.floor((length - SIZE) / FRAMES));
  for (let at = 0; at + SIZE <= length; at += hop) {
    // Two real signals in one transform: together the bins of both sides hold the power of both.
    const wave = channels.map(a => Float64Array.from(a.subarray(at, at + SIZE), (v, i) => v * (.5 - .5 * Math.cos(2 * Math.PI * i / SIZE))));
    const re = wave[0], im = wave[1] ?? new Float64Array(SIZE);
    fft(re, im);
    eqBands.forEach((hz, b) => {
      const width = SIZE / buf.sampleRate, end = Math.min(SIZE / 2 - 1, Math.round(hz * Math.SQRT2 * width));
      for (let k = Math.max(1, Math.round(hz / Math.SQRT2 * width)); k < end; k++)
        power[b] += re[k] ** 2 + im[k] ** 2 + re[SIZE - k] ** 2 + im[SIZE - k] ** 2;
    });
  }
  const top = Math.max(...power);
  return top > 1e-6 ? power.map(p => Math.max(FLOOR, 10 * Math.log10(p / top + 1e-12))) : null;
}

// What the eight filters together do at one frequency, in dB. The formulas are those of BiquadFilterNode.
export function eqResponse(gains: readonly number[], hz: number, rate = 48000) {
  return gains.reduce((sum, gain, i) => {
    if (!gain) return sum;
    const A = 10 ** (gain / 40), w = 2 * Math.PI * eqBands[i] / rate, cos = Math.cos(w), shelf = i === 0 || i === 7;
    const alpha = shelf ? Math.sin(w) / 2 * Math.SQRT2 : Math.sin(w) / 2.7, root = 2 * Math.sqrt(A) * alpha, d = i ? -1 : 1;
    const [b0, b1, b2, a0, a1, a2] = shelf
      ? [A * (A + 1 - d * (A - 1) * cos + root), d * 2 * A * (A - 1 - d * (A + 1) * cos), A * (A + 1 - d * (A - 1) * cos - root),
        A + 1 + d * (A - 1) * cos + root, -d * 2 * (A - 1 + d * (A + 1) * cos), A + 1 + d * (A - 1) * cos - root]
      : [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
    const z = 2 * Math.PI * hz / rate, power = (x: number, y: number, v: number) =>
      (x + y * Math.cos(z) + v * Math.cos(2 * z)) ** 2 + (y * Math.sin(z) + v * Math.sin(2 * z)) ** 2;
    return sum + 10 * Math.log10(power(b0, b1, b2) / power(a0, a1, a2));
  }, 0);
}

const LIMIT = 6, STRENGTH = .75;
// Gains that bring the tone of the mix closer to the reference: three quarters of the way, at most 6 dB in a band.
// The loudness does not count, only the balance of the bands. A band that is nearly silent in one of them stays.
export function matchGains(mix: readonly number[], reference: readonly number[]): number[] {
  const usable = mix.map((v, i) => v > -60 && reference[i] > -60);
  const apart = reference.map((v, i) => v - mix[i]), known = apart.filter((_, i) => usable[i]).sort((a, b) => a - b);
  if (known.length < 3) return mix.map(() => 0);
  const middle = (known[(known.length - 1) >> 1] + known[known.length >> 1]) / 2;
  const wanted = apart.map((v, i) => usable[i] ? Math.max(-LIMIT, Math.min(LIMIT, (v - middle) * STRENGTH)) : 0);
  // Neighbouring filters reach into each other's band, so the gains are corrected a few times.
  let gains = wanted;
  for (let k = 0; k < 12; k++)
    gains = gains.map((g, i) => usable[i] ? Math.max(-LIMIT, Math.min(LIMIT, g + .7 * (wanted[i] - eqResponse(gains, eqBands[i])))) : 0);
  return gains.map(g => Math.round(g * 2) / 2 || 0);
}
