import { inPath } from './effects.ts';
import { finalLimit, isSmoothLimit, limiterFrames } from './limiter.ts';
import { bars, unit } from './project-time.ts';

type Effect = { id: string; v: number; on?: boolean; smooth?: boolean; curve?: { s: number; v: number }[] };
type MixTracks = { tracks: readonly { rack: readonly Effect[] }[]; master: { rack: readonly Effect[] } };

// Browsers build DynamicsCompressorNode with a fixed 6 ms look-ahead and do not report it.
// Measured in Chrome: 264 frames at 44.1 kHz, 288 at 48 kHz, 576 at 96 kHz.
export const compressorFrames = (rate: number) => Math.floor(rate * .006);

// The delay of one effect. One that is off or set to zero is not in the signal path at all, one with an
// automation curve always is.
export const effectFrames = (f: Effect, rate: number) =>
  f.id === 'comp' && inPath(f) ? compressorFrames(rate) : isSmoothLimit(f) ? limiterFrames(rate) : 0;

export const rackFrames = (rack: readonly Effect[], rate: number) =>
  rack.reduce((sum, f) => sum + effectFrames(f, rate), 0);

// Delays in whole sample frames. `tracks[i]` is the extra delay of a track that brings it
// level with the slowest one, `aligned` is where all tracks meet, `total` includes the master.
// A stem is rendered alone, so it is compared only with itself. A raw render has no output stage.
export function mixDelays(x: MixTracks, stem: number, rate: number, masteringCompressor: boolean, raw = false) {
  const own = x.tracks.map((t, i) => stem < 0 || i === stem ? rackFrames(t.rack, rate) : 0);
  const aligned = Math.max(0, ...own);
  return {
    tracks: own.map(n => aligned - n),
    aligned,
    total: aligned + rackFrames(x.master.rack, rate) + Number(masteringCompressor) * compressorFrames(rate) -
      (raw && finalLimit(x.master.rack) ? limiterFrames(rate) : 0),
  };
}

// A sidechain gets the raw sound of its source, which is ready at `sourceWait`. The ducked signal passes the
// effect at `own` frames (delay of its track and of the effects before it). Returns how long the key waits.
// `later` is the delay of the effects after the sidechain: when the source itself is that late, the key cannot
// come earlier. A stem has to repeat that, `sourceOwn` is the delay of the rack of the source in the full mix.
export const keyFrames = (own: number, later: number, sourceWait: number, sourceOwn: number) =>
  Math.max(0, own + Math.max(0, later - sourceOwn) - sourceWait);

// Seconds until the effects of a rack are 72 dB down after their input stops. The numbers belong to the echo
// and the reverb in graph(): every repeat of the echo has 0.32 of the level of the one before.
const FADED = 72;
const rackTail = (rack: readonly Effect[], u: number) => rack.reduce((sum, f) => {
  if (!inPath(f)) return sum;
  if (f.id === 'verb') return sum + 1.7;
  if (f.id !== 'delay') return sum;
  const first = 20 * Math.log10(.7 * (f.curve?.length ? 1 : f.v)), step = -20 * Math.log10(.32);
  return sum + Math.max(0, Math.floor((FADED + first) / step) + 1) * 3 * u;
}, 0);

type Sounding = Parameters<typeof bars>[0] & Parameters<typeof unit>[0] & {
  tracks: readonly { inst?: string; release?: number; rack: readonly Effect[];
    notes: readonly { s: number; d: number; muted?: boolean }[] }[];
  master: { rack: readonly Effect[] };
};
// Seconds a rendered song needs after its last bar. The same for the mix and for every track, so that exported
// tracks have one length. Without echo and reverb it is TAIL, the longest release of a note.
export const TAIL = 2;
export function songTail(x: Sounding) {
  const u = unit(x), end = bars(x) * 16, after = rackTail(x.master.rack, u);
  return Math.max(TAIL, ...x.tracks.map(t => {
    const ring = rackTail(t.rack, u) + after;
    if (!ring) return 0;
    let last = -Infinity;
    // A drum sound plays up to two seconds, however short its note is.
    for (const n of t.notes) if (!n.muted) last = Math.max(last, (n.s + 1 - end) * u + (t.inst === 'drum' ? TAIL : n.d * u + (t.release ?? 0)));
    return Math.min(TAIL, last) + ring;
  }));
}

// Moves a rendered buffer back by the delay of the mix. The end is filled with silence.
export function removeDelay(buffer: Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData'>, frames: number) {
  if (!frames) return;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const a = buffer.getChannelData(c);
    a.copyWithin(0, frames);
    a.fill(0, Math.max(0, a.length - frames));
  }
}

// Opus files begin with a warm-up part. A decoder removes it when the header declares it.
// Chrome writes 0 into the header, so the 312 samples (6.5 ms) of the encoder stay in the audio.
// Opus blocks are multiples of 2.5 ms: a length that still fits them means nothing was removed.
const OPUS_WARM_UP = 312;
export function codecDelay(data: Uint8Array, seconds: number) {
  const name = [...'OpusHead'].map(c => c.charCodeAt(0));
  for (let i = 0; i < Math.min(data.length - 12, 4096); i++) {
    if (!name.every((c, k) => data[i + k] === c)) continue;
    const blocks = seconds * 400, declared = data[i + 10] | data[i + 11] << 8;
    return Math.abs(blocks - Math.round(blocks)) < .02 ? (declared || OPUS_WARM_UP) / 48000 : 0;
  }
  return 0;
}

// A recorder gets the microphone in blocks (usually 10 ms), so its file begins with the block that
// was being filled when start() was called, and the browser does not tell when that block began.
// Probe recorders started a little earlier answer it: a probe with the same sound from its first
// sample got the same first block, so no block arrived between the two calls.
export const PROBE_STEP = .0025;

// `starts` holds the start times of the probes and, last, of the take itself.
// Returns the most likely start of the first block, at most half a step away from the true one.
export function blockStart(starts: readonly number[], same: readonly boolean[]) {
  const last = starts.length - 1;
  let first = last;
  while (first > 0 && same[first - 1]) first--;
  return first ? (starts[first - 1] + starts[first]) / 2 : starts[0] - PROBE_STEP / 2;
}

// Compares two decoded recordings from their first sample. The end of the shorter one is left out:
// its last packet is cut at another moment.
export function sameStart(a: Float32Array, b: Float32Array) {
  const n = Math.min(a.length, b.length) - 6000;
  if (n < 2400) return false;
  for (let i = 0; i < n; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return false;
  return true;
}

// The parts of an AudioContext that tell when its sound is heard.
interface OutputClock {
  currentTime: number; baseLatency?: number; outputLatency?: number;
  getOutputTimestamp?(): { contextTime?: number; performanceTime?: number };
}
// When a moment of the audio clock leaves the speakers, in seconds of performance.now().
export function heardAt(c: OutputClock, time: number) {
  const now = performance.now() / 1000, out = c.getOutputTimestamp?.();
  // The browser names a moment of the audio clock and when it leaves. This pair gets old while the sound stands still,
  // then only the delay that the device reports is known.
  const delay = out?.performanceTime && out.contextTime ? out.performanceTime / 1000 - now + c.currentTime - out.contextTime : NaN;
  return now + time - c.currentTime + (delay > -.03 && delay < 1 ? delay : (c.baseLatency || 0) / 2 + (c.outputLatency || 0));
}

// The audio clock goes forward in blocks of about 10 ms, so one look at it can be a whole block late. The returned
// function takes every new measurement of one moment, in milliseconds, and gives the average. A larger difference
// is no block: the sound stood still, for example because the headphones changed.
export function steadyMoment() {
  let moment = NaN;
  return (seen: number) => moment = Math.abs(seen - moment) < 50 ? moment + (seen - moment) / 8 : seen;
}

// Position inside the recorded file, in seconds, of the moment when the performer heard the first
// beat. `file` and `beat` are on the same clock; `input` is the delay that the device reports.
export function takeLead(t: { file: number; beat: number; input: number; codec: number }) {
  const input = Number.isFinite(t.input) ? Math.min(1, Math.max(0, t.input)) : 0;
  return Math.max(0, t.beat - t.file + input + t.codec);
}
