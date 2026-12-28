import assert from 'node:assert/strict';
import { stretch } from '../src/core/time-stretch.ts';

const rate = 22050;
const createBuffer = ({ length, sampleRate, numberOfChannels }) => {
  const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  return { length, sampleRate, numberOfChannels, getChannelData: c => channels[c],
    copyToChannel: (a, c) => channels[c].set(a) };
};
const buffer = (seconds, ...voices) => {
  const b = createBuffer({ length: Math.round(seconds * rate), sampleRate: rate, numberOfChannels: voices.length });
  voices.forEach((fn, c) => b.getChannelData(c).forEach((_, i, a) => { a[i] = fn(i / rate); }));
  return b;
};
const cut = (b, start, end, seconds, semi = 0, reverse = false) =>
  stretch(b, start, end, seconds, semi, reverse, createBuffer, () => Error('length'));
const sine = f => t => .5 * Math.sin(2 * Math.PI * f * t);
// Frequency from rising zero crossings, without the edges where the window fades.
const frequency = a => {
  const part = a.subarray(Math.round(a.length * .1), Math.round(a.length * .9)), at = [];
  for (let i = 1; i < part.length; i++)
    if (part[i - 1] < 0 && part[i] >= 0) at.push(i - part[i] / (part[i] - part[i - 1]));
  return rate * (at.length - 1) / (at.at(-1) - at[0]);
};

// A plain trim is the same samples in every channel, also when it is longer than ten minutes.
const stereo = buffer(1, sine(440), sine(330));
const trimmed = cut(stereo, .25, .75, .5);
assert.equal(trimmed.length, rate / 2);
for (const c of [0, 1])
  assert.deepEqual(trimmed.getChannelData(c), stereo.getChannelData(c).slice(Math.floor(.25 * rate), Math.floor(.25 * rate) + rate / 2));
const slow = { length: 6010, sampleRate: 10, numberOfChannels: 1, getChannelData: () => new Float32Array(6010).fill(.5) };
assert.equal(cut(slow, 0, 601, 601).length, 6010);
assert.throws(() => cut(slow, 0, 600, 601), /length/);

// Length and pitch change independently.
const tone = buffer(1, sine(440), t => .5 * sine(440)(t));
for (const [factor, semi] of [[.5, 0], [1.5, 0], [3, 0], [1, 12], [1, -12], [1.5, 7], [.75, -5]]) {
  const out = cut(tone, 0, 1, factor, semi), wanted = 440 * 2 ** (semi / 12);
  assert.deepEqual([out.length, out.sampleRate, out.numberOfChannels], [Math.round(factor * rate), rate, 2]);
  for (const c of [0, 1]) {
    const found = frequency(out.getChannelData(c));
    assert.ok(Math.abs(found / wanted - 1) < .02, `x${factor} ${semi}: ${found} instead of ${wanted}`);
  }
}

// A reversed clip plays the end of its part first.
const click = buffer(1, t => Math.abs(t - .3) < .002 ? 1 : 0);
const peak = a => a.reduce((best, v, i) => Math.abs(v) > Math.abs(a[best]) ? i : best, 0) / rate;
assert.ok(Math.abs(peak(cut(click, 0, 1, 1, 0, true).getChannelData(0)) - .7) < .005);
assert.ok(Math.abs(peak(cut(click, .2, 1, .8, 0, true).getChannelData(0)) - .7) < .005);

// The second channel uses the grain positions of the first one, so the stereo picture does not move.
const wide = cut(buffer(.5, sine(200), t => 2 * sine(200)(t)), 0, .5, .8, 3), left = wide.getChannelData(0);
assert.deepEqual(wide.getChannelData(1), left.map(v => v * 2));

// Very short clips are finite, a clip without samples is refused.
const noise = buffer(.01, t => Math.sin(t * 1e6));
for (const samples of [2, 3, 31, 64, 200]) {
  const out = cut(noise, 0, samples / rate, samples * 2 / rate, 5);
  assert.equal(out.length, samples * 2);
  assert.ok(out.getChannelData(0).every(Number.isFinite));
}
for (const [start, end] of [[0, 0], [.005, .005], [.005, .004], [.01, .02], [0, 1 / rate]])
  assert.throws(() => cut(noise, start, end, .1), /length/);

console.log('PASS clip trim, time stretch and pitch change, reversed, stereo, very short and empty clips');
