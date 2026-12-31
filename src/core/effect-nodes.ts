import { effectNumber, type RackEffect } from './effects.ts';

// Rack effects from standard Web Audio nodes. No AudioWorklet: the page policy allows no script URLs.
// None of them delays the dry signal, so mixDelays() has nothing to add for them.
type Curve = Float32Array<ArrayBuffer>;
export interface EffectNodes {
  input: AudioNode;
  output: AudioNode;
  // What the main amount drives: `map` turns the amount into the value of the parameter. `bend`: not a straight line.
  amount: { param: AudioParam; map: (v: number) => number; bend?: boolean }[];
  // Ends feedback loops and oscillators, they would keep the nodes alive.
  dispose?(): void;
}

const HALF = 32768;
// A WaveShaper reads -1..1. Levels are never negative, so only the right half is used.
const levelCurve = (map: (x: number) => number): Curve => {
  const curve = new Float32Array(2 * HALF + 1);
  for (let i = 0; i <= HALF; i++) curve[HALF + i] = map(i / HALF);
  curve.fill(curve[HALF], 0, HALF);
  return curve;
};
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
const share = (x: number) => Math.max(0, Math.min(1, x));

// The level of a signal as another signal: the larger channel, held for 128 frames and then falling
// exponentially. `scale` brings the interesting levels into 0..1, louder ones stay at 1.
// `release` is the time of a fall by 40 dB.
export function levelOf(c: BaseAudioContext, scale: number, release: number) {
  const gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
  const absolute = () => { const s = c.createWaveShaper(); s.curve = new Float32Array([1, 0, 1]); return s; };
  const wait = (frames: number) => { const d = c.createDelay(1); d.delayTime.value = frames / c.sampleRate; return d; };
  // max(a, b) = (a + b + |a - b|) / 2
  const larger = (a: AudioNode, b: AudioNode) => {
    const minus = gain(-1), difference = absolute(), out = gain(.5);
    a.connect(difference); b.connect(minus).connect(difference);
    a.connect(out); b.connect(out); difference.connect(out);
    return out;
  };
  const input = gain(scale), split = c.createChannelSplitter(2), left = absolute(), right = absolute();
  input.channelCount = 2;
  input.channelCountMode = 'explicit';
  input.connect(split);
  split.connect(left, 0); split.connect(right, 1);
  let level: AudioNode = larger(left, right);
  // The shortest loop that Web Audio allows is one block of 128 frames. The hold fills it.
  for (let frames = 1; frames < 128; frames *= 2) {
    const earlier = wait(frames);
    level.connect(earlier);
    level = larger(level, earlier);
  }
  const loop = wait(128), fall = gain(10 ** (-2 * 128 / (c.sampleRate * release)));
  const output = larger(level, fall);
  output.connect(loop).connect(fall);
  return { input, output, dispose() { loop.disconnect(); output.disconnect(); input.disconnect(); } };
}

const shaped = (c: BaseAudioContext, source: AudioNode, map: (x: number) => number) => {
  const s = c.createWaveShaper();
  s.curve = levelCurve(map);
  source.connect(s);
  return s;
};
// Two equal poles: smooth and without ringing. About 2 ms at 150 Hz.
const smoothed = (c: BaseAudioContext, source: AudioNode, hz: number) => {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = hz;
  f.Q.value = -6.0206;
  source.connect(f);
  return f;
};

// ---------------------------------------------------------------- sidechain

// How much of the ducking a level causes: nothing below -40 dBFS, all of it from -12 dBFS up.
export const duckDepth = (level: number) => share((db(level) + 40) / 28);

// `key` receives the other track. It works on the raw sound of that track, before its effects and fader, so
// two tracks can duck each other without a loop, and a muted track still works as a silent key.
// `late` frames bring the key level with the sound that is ducked.
export function createDuck(c: BaseAudioContext, f: RackEffect, late = 0): EffectNodes & { key: AudioNode } {
  const scale = 4, output = c.createGain(), depth = c.createGain();
  const level = levelOf(c, scale, effectNumber(f, 'release'));
  let control: AudioNode = shaped(c, level.output, x => duckDepth(x / scale));
  if (late) {
    const line = c.createDelay(1);
    line.delayTime.value = late / c.sampleRate;
    control.connect(line);
    control = line;
  }
  depth.gain.value = -f.v;
  smoothed(c, control, 150).connect(depth).connect(output.gain);
  return { input: output, output, key: level.input, amount: [{ param: depth.gain, map: v => -v }], dispose: level.dispose };
}

// ---------------------------------------------------------------- dynamics

// Lowers the high band while it is loud compared with the whole signal, as in "s" and "sh". It looks at
// the ratio, so a quiet voice is treated like a loud one.
const HISS_DB = 18;
export function createDeEsser(c: BaseAudioContext, f: RackEffect): EffectNodes {
  const hz = effectNumber(f, 'freq'), scale = .5, floor = -70;
  const shelf = c.createBiquadFilter(), high = c.createBiquadFilter(), depth = c.createGain();
  shelf.type = 'highshelf';
  shelf.frequency.value = hz * .8;
  shelf.gain.value = 0;
  high.type = 'highpass';
  high.frequency.value = hz;
  const input = c.createGain(), all = levelOf(c, scale, .05), top = levelOf(c, scale, .05);
  input.connect(shelf);
  input.connect(all.input);
  input.connect(high).connect(top.input);
  // Levels in decibels: 0 is the floor, 1 is 0 dBFS.
  const decibels = (x: number) => share(1 - db(x / scale) / floor);
  const minus = c.createGain(), ratio = c.createGain();
  minus.gain.value = -1;
  shaped(c, top.output, decibels).connect(ratio);
  shaped(c, all.output, decibels).connect(minus).connect(ratio);
  // The ratio is negative: -14 dB is a normal voice, from -4 dB up it is hiss.
  const hiss = c.createWaveShaper(), curve = new Float32Array(2 * HALF + 1);
  for (let i = 0; i < curve.length; i++) curve[i] = share(((i / HALF - 1) * -floor + 14) / 10);
  hiss.curve = curve;
  ratio.connect(hiss);
  // Noise below -55 dBFS is not hiss of a voice.
  const open = c.createGain();
  open.gain.value = 0;
  shaped(c, top.output, x => share((db(x / scale) + 55) / 10)).connect(open.gain);
  hiss.connect(open);
  depth.gain.value = -HISS_DB * f.v;
  smoothed(c, open, 150).connect(depth).connect(shelf.gain);
  return { input, output: shelf, amount: [{ param: depth.gain, map: v => -HISS_DB * v }],
    dispose() { all.dispose(); top.dispose(); } };
}

// Downward expander: below the threshold the track becomes quieter, 2.5 dB for every dB. It cleans the
// pauses of a recording. It does not remove the noise under the voice.
export function createExpander(c: BaseAudioContext, f: RackEffect): EffectNodes {
  const threshold = 10 ** (effectNumber(f, 'threshold') / 20), scale = .5 / threshold;
  const input = c.createGain(), output = c.createGain(), depth = c.createGain();
  const level = levelOf(c, scale, effectNumber(f, 'release'));
  input.connect(output);
  input.connect(level.input);
  // The gain is 1 - v in silence and rises to 1 with the level.
  output.gain.value = 1 - f.v;
  depth.gain.value = f.v;
  smoothed(c, shaped(c, level.output, x => Math.min(1, (2 * x) ** 1.5)), 150).connect(depth).connect(output.gain);
  return { input, output, dispose: level.dispose,
    amount: [{ param: output.gain, map: v => 1 - v }, { param: depth.gain, map: v => v }] };
}

// ---------------------------------------------------------------- filter, utility, doubler

const filterTypes = ['lowpass', 'highpass', 'bandpass'] as const;
export const filterHz = (v: number) => 20 * 1000 ** share(v);
export function createFilter(c: BaseAudioContext, f: RackEffect): EffectNodes {
  const filter = c.createBiquadFilter(), res = effectNumber(f, 'res'), type = Math.round(effectNumber(f, 'type'));
  filter.type = filterTypes[type];
  filter.frequency.value = 20;
  // Decibels for low-pass and high-pass, a factor for band-pass.
  filter.Q.value = type === 2 ? .7 + res * 11 : res * 24;
  // The cutoff moves through octaves evenly, `detune` does that with straight lines.
  const map = (v: number) => 1200 * Math.log2(1000) * share(v);
  filter.detune.value = map(f.v);
  return { input: filter, output: filter, amount: [{ param: filter.detune, map }] };
}

// A mono signal has no width, so it passes only the gain and stays mono.
export function createUtility(c: BaseAudioContext, f: RackEffect, mono: boolean): EffectNodes {
  const level = c.createGain(), width = effectNumber(f, 'width'), below = effectNumber(f, 'mono');
  level.gain.value = f.v;
  const amount = [{ param: level.gain, map: (v: number) => v }];
  if (mono || width === 1 && !below) return { input: level, output: level, amount };
  const gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
  level.channelCount = 2;
  level.channelCountMode = 'explicit';
  const split = c.createChannelSplitter(2), merge = c.createChannelMerger(2);
  const mid = gain(.5), side = gain(.5 * width), right = gain(-.5 * width);
  level.connect(split);
  split.connect(mid, 0); split.connect(mid, 1);
  split.connect(side, 0); split.connect(right, 1);
  let sides: AudioNode = gain(1);
  side.connect(sides); right.connect(sides);
  if (below) {
    const high = c.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = below;
    high.Q.value = -3.0103;
    sides.connect(high);
    sides = high;
  }
  const minus = gain(-1);
  mid.connect(merge, 0, 0); mid.connect(merge, 0, 1);
  sides.connect(merge, 0, 0); sides.connect(minus).connect(merge, 0, 1);
  return { input: level, output: merge, amount };
}

// Two quiet copies, left and right, a little late and slowly drifting in pitch by about 7 cents.
export function createDoubler(c: BaseAudioContext, f: RackEffect, mono: boolean): EffectNodes {
  const input = c.createGain(), output = c.createGain(), voices = c.createGain(), time = effectNumber(f, 'time') / 1000;
  output.channelCount = 2;
  output.channelCountMode = 'explicit';
  // The copies make the track stereo. The panner plays a mono track 3 dB lower: keep that level.
  if (mono) output.gain.value = Math.SQRT1_2;
  input.connect(output);
  voices.gain.value = f.v * .8;
  const drifts: OscillatorNode[] = [];
  for (const [pan, rate, extra] of [[-.9, .43, 0], [.9, .61, .0047]]) {
    // Always one channel: a change would empty the delay line.
    const line = c.createDelay(.1), drift = c.createOscillator(), depth = c.createGain(), place = c.createStereoPanner();
    line.channelCount = 1;
    line.channelCountMode = 'explicit';
    line.delayTime.value = time + extra;
    drift.frequency.value = rate;
    depth.gain.value = .0041 / (2 * Math.PI * rate);
    drift.connect(depth).connect(line.delayTime);
    drift.start();
    place.pan.value = pan;
    input.connect(line).connect(place).connect(voices);
    drifts.push(drift);
  }
  voices.connect(output);
  return { input, output, amount: [{ param: voices.gain, map: v => v * .8 }], dispose() { drifts.forEach(d => d.stop()); } };
}

// ---------------------------------------------------------------- older effects with an automation curve

// Without a curve these are one WaveShaper each, see graph() in audio.js. Its shape cannot change during
// playback, so here gains before and after a fixed shape do it. A flat curve sounds like the fixed effect.
const shaper = (c: BaseAudioContext, points: number, map: (a: number) => number) => {
  const s = c.createWaveShaper(), half = (points - 1) / 2;
  s.curve = Float32Array.from({ length: points }, (_, i) => map(i / half - 1));
  return s;
};
const straight = (c: BaseAudioContext) => shaper(c, 3, a => a);

export function createMovingDrive(c: BaseAudioContext): EffectNodes {
  const input = straight(c), before = c.createGain(), after = c.createGain(), most = 7;
  input.connect(before).connect(shaper(c, 4097, a => Math.tanh(a * most))).connect(after);
  const force = (v: number) => 1 + v * 6;
  return { input, output: after, amount: [{ param: before.gain, map: v => force(v) / most },
    { param: after.gain, map: v => 1 / Math.sqrt(force(v)), bend: true }] };
}

export function createMovingCrush(c: BaseAudioContext): EffectNodes {
  const input = c.createGain(), output = c.createGain(), amount: EffectNodes['amount'] = [];
  for (let bits = 2; bits <= 13; bits++) {
    const on = c.createGain();
    input.connect(shaper(c, 4097, a => Math.round(a * 2 ** bits) / 2 ** bits)).connect(on).connect(output);
    amount.push({ param: on.gain, map: v => Number(Math.round(13 - v * 11) === bits), bend: true });
  }
  return { input, output, amount };
}

export const ceilingOf = (v: number) => Math.min(1, Math.max(.05, v));
export function createMovingClip(c: BaseAudioContext): EffectNodes {
  const before = c.createGain(), after = c.createGain();
  before.connect(straight(c)).connect(after);
  return { input: before, output: after, amount: [{ param: before.gain, map: v => 1 / ceilingOf(v), bend: true }, { param: after.gain, map: ceilingOf }] };
}
