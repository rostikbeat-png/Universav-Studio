// Look-ahead peak limiter built from standard Web Audio nodes, so it needs no AudioWorklet and no
// change of the page security policy. It limits SAMPLE peaks. It does not measure the curve between
// the samples, so it is not a true-peak limiter.
//
// level   = the larger absolute value of both channels, held for four windows
// release = the held level, or the previous one falling exponentially, whichever is higher
// cut     = the share of the signal to take away, smoothed over one window
// output  = the signal delayed by one window, minus its cut
//
// The hold covers every moment that the smoothing can see, therefore the average of `cut` is never
// smaller than what the sample needs: the ceiling holds without clipping.
const LOOKAHEAD = .005;
const RELEASE = .08;
// Levels up to +36 dBFS are measured. WaveShaper input is limited to -1..1.
const RANGE = 64;
// Leaves room for rounding in the browser: 0.001 dB.
const MARGIN = .9999;

const windowPower = (rate: number) => Math.ceil(Math.log2(rate * LOOKAHEAD));

// 255 frames at 44.1 and 48 kHz (5.8 and 5.3 ms), 511 at 96 kHz.
export const limiterFrames = (rate: number) => 2 ** windowPower(rate) - 1;

export const isSmoothLimit = (f: { id: string; on?: boolean; smooth?: boolean }) =>
  f.id === 'limit' && !!f.on && !!f.smooth;

// The last smooth limiter of the master works after the fader and replaces the output saturation.
export const finalLimit = <F extends { id: string; on?: boolean; smooth?: boolean }>(rack: readonly F[]) =>
  rack.findLast(isSmoothLimit);

export function createLimiter(c: BaseAudioContext, limit: number, channels = 2) {
  const rate = c.sampleRate, power = windowPower(rate), frames = 2 ** power - 1;
  const top = Math.min(1, Math.max(.05, limit)), ceiling = top * MARGIN;
  const gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
  const shaper = (curve: Float32Array<ArrayBuffer>) => { const s = c.createWaveShaper(); s.curve = curve; return s; };
  const wait = (count: number) => { const d = c.createDelay(1); d.delayTime.value = count / rate; return d; };
  const absolute = () => shaper(new Float32Array([1, 0, 1]));
  // max(a, b) = (a + b + |a - b|) / 2
  const larger = (a: AudioNode, b: AudioNode) => {
    const minus = gain(-1), difference = absolute(), out = gain(.5);
    a.connect(difference); b.connect(minus).connect(difference);
    a.connect(out); b.connect(out); difference.connect(out);
    return out;
  };

  const input = gain(1), line = wait(frames), reduced = gain(1);
  // Always the same number of channels: a change would empty the delay line.
  input.channelCount = channels;
  input.channelCountMode = 'explicit';
  // A straight line up to the ceiling, so it does nothing in normal work. It stops what the level
  // meter cannot see: input above +36 dBFS, and the first block of a render, where Chrome
  // sometimes calculates the feedback loop too late (0.03 dB over the ceiling).
  const output = shaper(new Float32Array([-top, top]));
  input.connect(line).connect(reduced).connect(gain(1 / top)).connect(output);

  const scaled = gain(1 / RANGE), split = c.createChannelSplitter(2);
  input.connect(scaled).connect(split);
  const left = absolute(), right = absolute();
  split.connect(left, 0); split.connect(right, 1);
  let level: AudioNode = larger(left, right);
  for (let step = 0; step < power + 2; step++) {
    const earlier = wait(2 ** step);
    level.connect(earlier);
    level = larger(level, earlier);
  }

  // The shortest loop that Web Audio allows is one block of 128 frames.
  const loop = wait(128), fall = gain(Math.exp(-128 / (rate * RELEASE)));
  const envelope = larger(level, fall);
  envelope.connect(loop).connect(fall);

  const half = 32768, curve = new Float32Array(2 * half + 1);
  for (let i = 1; i <= half; i++) curve[half + i] = Math.max(0, 1 - ceiling / (i / half * RANGE));
  const smooth = c.createConvolver(), kernel = c.createBuffer(1, frames + 1, rate), weights = kernel.getChannelData(0);
  let sum = 0;
  for (let i = 0; i <= frames; i++) sum += weights[i] = Math.sin(Math.PI * (i + .5) / (frames + 1)) ** 2;
  for (let i = 0; i <= frames; i++) weights[i] /= sum;
  smooth.normalize = false;
  smooth.buffer = kernel;
  envelope.connect(shaper(curve)).connect(smooth).connect(gain(-1)).connect(reduced.gain);

  return {
    input, output, frames,
    // The feedback loop would keep the nodes alive after playback.
    dispose() { loop.disconnect(); envelope.disconnect(); input.disconnect(); output.disconnect(); },
  };
}
