import { nearest } from './music-theory.ts';
import { unit } from './project-time.ts';

type VoiceBuffer = Pick<import('./audio-buffer.ts').PcmBuffer, 'sampleRate' | 'getChannelData'>;
type VoiceProject = Pick<import('./project.d.ts').Project, 'key' | 'mode' | 'bpm'>;
type VoiceNote = Pick<import('./project.d.ts').Note, 'n' | 's' | 'd' | 'v'>;
// `h` and `n` are the start and length of a frame in samples. A frame without a voice has no target.
type VoiceFrame = { h: number; n: number; period: number; midi: number; target: number };

// Normalized autocorrelation on short mono frames, voiced sections only.
export function voicePitch(buf: VoiceBuffer, x: VoiceProject, offset = 0) {
  const a = buf.getChannelData(0),
    sr = buf.sampleRate,
    skip = Math.max(1, Math.floor(sr / 11000)),
    hop = Math.round(sr * 0.04),
    result: VoiceFrame[] = [],
    segments: VoiceNote[] = [];
  let active: VoiceNote | null = null;
  for (let h = 0; h < a.length; h += hop) {
    let n = Math.min(hop, a.length - h),
      lag = 0,
      best = 0,
      score: number[] = [],
      energy = 0;
    for (let i = 0; i < n; i += skip) energy += a[h + i] ** 2;
    let rms = Math.sqrt((energy * skip) / n);
    if (rms > 0.009 && n > sr * 0.025) {
      for (
        let d = Math.floor(sr / 880 / skip);
        d <= Math.ceil(sr / 72 / skip);
        d++
      ) {
        let dot = 0,
          power = 0;
        for (let i = h; i < h + n - d * skip; i += skip) {
          let v = a[i],
            w = a[i + d * skip];
          dot += v * w;
          power += v * v + w * w;
        }
        score[d] = (2 * dot) / (power + 1e-10);
        if (
          score[d - 1] > 0.76 &&
          score[d - 1] > score[d] &&
          score[d - 1] > score[d - 2] &&
          score[d - 1] > best + 0.028
        ) {
          best = score[d - 1];
          lag =
            d -
            1 +
            (0.5 * (score[d] - score[d - 2])) /
              (2 * score[d - 1] - score[d] - score[d - 2] || 1);
        }
      }
    }
    let midi = lag > 0 ? 69 + 12 * Math.log2(sr / (lag * skip * 440)) : 0,
      target = midi ? nearest(midi, x.key, x.mode) : 0;
    let frame = { h, n, period: lag * skip, midi, target };
    result.push(frame);
    if (!target) {
      active = null;
      continue;
    }
    if (!active || active.n !== target) {
      active = {
        n: target,
        s: offset + h / sr / unit(x),
        v: Math.max(0.16, Math.min(rms * 3, 0.9)),
        d: 0,
      };
      segments.push(active);
    }
    active.d += n / sr / unit(x);
  }
  return {
    frames: result,
    notes: segments.filter((n) => n.d * unit(x) > 0.074),
  };
}

// Overlap and add voice periods at the target spacing. Keep unvoiced audio dry.
export function tuneVoice(a: Float32Array, sr: number, frames: readonly VoiceFrame[]) {
  let L = a.length,
    v = new Float32Array(L),
    w = new Float32Array(L);
  let gate = 0;
  for (let f of frames) {
    if (!f.target) {
      gate = f.h + f.n;
      continue;
    }
    let P = f.period,
      dst = sr / (440 * 2 ** ((f.target - 69) / 12));
    for (let o = Math.max(gate, f.h); o < f.h + f.n; o += dst) {
      let pos = f.h + Math.round((o - f.h) / P) * P;
      for (let i = -Math.floor(P); i <= P; i++) {
        let k = Math.round(o + i),
          j = Math.round(pos + i);
        if (k < 0 || j < 0 || k >= L || j >= L) continue;
        let gain = 0.5 + 0.5 * Math.cos((Math.PI * i) / P);
        w[k] += gain;
        v[k] += gain * a[j];
      }
      gate = o + dst;
    }
  }
  for (let i = 0; i < L; i++) v[i] = w[i] > 0.001 ? v[i] / w[i] : a[i];
  return v;
}
