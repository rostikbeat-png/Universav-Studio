import { keys, scale } from './music-theory.ts';

type ReferenceBuffer = Pick<import('./audio-buffer.ts').PcmBuffer, 'sampleRate' | 'getChannelData'>;
type ReferenceTonality = Pick<import('./project.d.ts').Project, 'key' | 'mode'>;

export function estimateTempo(a: Float32Array, sr: number) {
  const hop = Math.round(sr / 200),
    rate = sr / hop,
    E: number[] = [];
  let last = 0,
    lo = 0,
    mid = 0,
    H: number[] = [],
    max = 0;
  for (let i = 0; i < a.length - hop; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) {
      let v = a[j];
      lo += 0.021 * (v - lo);
      mid += 0.24 * (v - mid);
      e +=
        Math.abs(v - mid) * 2 + Math.abs(lo) * 0.5 + Math.abs(mid - lo) * 0.22;
    }
    H.push(e);
    max = Math.max(max, e);
  }
  for (let i = 2; i < H.length - 2; i++) {
    let n = Math.max(0, H[i] - Math.max(H[i - 1], H[i - 2]));
    E.push(n ** 2);
  }
  let threshold = E.reduce((x, y) => x + y, 0) / Math.max(1, E.length) * 2;
  for (let i = 0; i < E.length; i++)
    E[i] = Math.sqrt(Math.max(0, E[i] - threshold));

  let best = -1,
    bpm = 0,
    sc: number[] = [];
  for (
    let lag = Math.round((rate * 60) / 195);
    lag <= (rate * 60) / 55;
    lag++
  ) {
    let v = 0;
    for (let i = lag; i < E.length; i++) v += E[i] * E[i - lag];
    v *= 1 - 0.0005 * lag;
    sc[lag] = v;
    if (v > best) {
      best = v;
      bpm = lag;
    }
  }
  if (!best) return 0;
  let l = sc[bpm - 1] || 0,
    r = sc[bpm + 1] || 0;
  return Math.round(
    (rate * 60) / (bpm + (0.5 * (r - l)) / (2 * best - r - l || 1)),
  );
}

// Tempo, key, one chord per bar and loudness steps of a reference track.
export function analyzeRef(buf: ReferenceBuffer, tooShort: () => Error) {
  let sr = buf.sampleRate,
    a = buf.getChannelData(0).subarray(0, sr * 150),
    bpm = estimateTempo(a, sr);
  if (!bpm || a.length < sr * 1.6) throw tooShort();
  let N = Math.min(8192, Math.floor(sr * 0.16)),
    hop = (60 / bpm) * sr,
    coefs = Array.from({ length: 48 }, (_, i) => 2 * Math.cos((Math.PI * 2 * 440 * 2 ** ((36 + i - 69) / 12)) / sr)),
    chroma: number[] = Array(12).fill(0),
    blocks: { ch: number[]; energy: number }[] = [];
  let w = Float32Array.from(
    { length: N },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
  );
  for (let k = 0; k * hop + N < a.length; k++) {
    let offset = Math.floor(k * hop + 0.12 * hop),
      bar = (blocks[Math.floor(k / 4)] ??= {
        ch: Array(12).fill(0),
        energy: 0,
      });
    if (offset + N >= a.length) break;
    let seg = a.slice(offset, offset + N);
    for (let i = 0; i < N; i++) {
      bar.energy += seg[i] ** 2;
      seg[i] *= w[i];
    }
    coefs.forEach((c, i) => {
      let b = 0,
        z = 0;
      for (let j = 0; j < N; j++) {
        let v = seg[j] + c * b - z;
        z = b;
        b = v;
      }
      let amp = Math.sqrt(Math.max(0, b * b + z * z - c * b * z));
      bar.ch[i % 12] += amp;
      chroma[i % 12] += amp;
    });
  }
  function best(ch: number[], triad = false) {
    let scores: (ReferenceTonality & { score: number })[] = [];
    for (let key = 0; key < 12; key++)
      for (let m of ["major", "minor"] as const) {
        let pcs = scale[m],
          score = 0;
        for (let i = 0; i < 12; i++) {
          let j = pcs.indexOf(i);
          score +=
            ch[(i + key) % 12] *
            ([1.25, triad ? 0 : 0.45, 1, 0.4, 1, 0.4, 0.48][j] ?? -0.24) *
            (triad && ![0, 2, 4].includes(j) ? 0 : 1);
        }
        scores.push({ key, mode: m, score });
      }
    return scores.sort((a, b) => b.score - a.score)[0];
  }
  let tonality = best(chroma),
    sections: { bar: number; level: string }[] = [],
    last = -1,
    max = Math.max(...blocks.map((b) => b.energy));
  blocks.forEach((b, i) => {
    let level = b.energy / max < 0.2 ? 0 : b.energy / max < 0.6 ? 1 : 2;
    if (last !== level) {
      sections.push({bar:i+1, level:["тихо","розвиток","пік"][level]});
      last = level;
    }
  });
  return {
    bpm,
    ...tonality,
    chords: blocks.map((b) => {
      let k = best(b.ch, true);
      return keys[k.key] + (k.mode === "minor" ? "m" : "");
    }),
    sections,
  };
}
