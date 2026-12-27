import assert from 'node:assert/strict';
import { separateSignal } from '../src/separate-signal.ts';

// No DOM, AudioContext or application globals. Include both ends of a partial FFT window.
for (const length of [1, 513, 2048, 25001]) {
  const left = Float32Array.from({ length }, (_, i) => 0.6 * Math.sin(i / 17));
  const right = Float32Array.from({ length }, (_, i) => 0.3 * Math.cos(i / 5));
  left[0] = 1;
  right[length - 1] = -1;
  const original = [left.slice(), right.slice()];
  const progress = [];
  const layers = await separateSignal(left, right, 44100, async value => {
    await Promise.resolve();
    progress.push(value);
  });
  assert.equal(layers.length, 4);
  assert.deepEqual([left, right], original);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((value, i) => i === 0 || value >= progress[i - 1]));
  for (const layer of layers) {
    assert.equal(layer.length, 2);
    for (const channel of layer) {
      assert.ok(channel instanceof Float32Array);
      assert.equal(channel.length, length);
    }
  }
  for (let c = 0; c < 2; c++) for (let i = 0; i < length; i++) {
    const sum = layers.reduce((total, layer) => total + layer[c][i], 0);
    assert.ok(Math.abs(sum - original[c][i]) < 1e-6);
  }
}

const sample = new Float32Array(1);
const empty = new Float32Array(0);
await assert.rejects(separateSignal(empty, empty, 48000), /Invalid PCM/);
await assert.rejects(separateSignal(sample, empty, 48000), /Invalid PCM/);
for (const rate of [0, -1, NaN, Infinity])
  await assert.rejects(separateSignal(sample, sample, rate), /Invalid PCM/);
await assert.rejects(separateSignal(sample, sample, 48000, async () => {
  throw Error('cancelled');
}), /cancelled/);
console.log('PASS isolated stereo separation, reconstruction, progress, cancellation and PCM validation');
