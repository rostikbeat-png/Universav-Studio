import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { wavePicture, waveShape, waveTable } from '../src/core/wave-shape.ts';

after(() => console.log('PASS pictures of sounds: no peak is missed, true length, fades, silence, long clips in pieces'));

const RATE = 48000;
const sound = (seconds, at) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => at(i / RATE));
const sine = (hz, level = 1) => t => level * Math.sin(2 * Math.PI * hz * t);
const picture = (channels, samples, pixels, level) => {
  const shape = waveShape(channels), table = waveTable(shape, samples, pixels);
  return { table, ...wavePicture(shape, samples, table, level) };
};

// Reads the paths back: the lowest and the highest value drawn in every column.
function drawn({ wave }) {
  const columns = [];
  const line = (x, y, dx, dy) => {
    for (let step = 0; step <= Math.abs(dx); step++) {
      const at = x + step * Math.sign(dx), value = -(dx ? y + dy * step / Math.abs(dx) : y);
      if (at % 2 === 0) continue; // The middle of a column is odd, its edges are even.
      const old = columns[(at - 1) / 2] ?? [Infinity, -Infinity];
      columns[(at - 1) / 2] = [Math.min(old[0], value), Math.max(old[1], value)];
    }
  };
  for (const path of wave) {
    assert.match(path, /^M\d+ -?\d+h1(l[-\d ]+)?h1V-?\d+h-1(l[-\d ]+)?h-1z$/, 'whole numbers only');
    let x = 0, y = 0;
    for (const [, command, text] of path.matchAll(/([MhlV])([-\d ]*)/g)) {
      const n = text.trim().split(' ').map(Number);
      if (command === 'M') [x, y] = n;
      else if (command === 'V') y = n[0];
      else for (let i = 0; i < n.length; i += 2) {
        const dy = command === 'l' ? n[i + 1] : 0;
        line(x, y, n[i], dy);
        x += n[i];
        y += dy;
        if (command === 'h') i--;
      }
    }
  }
  return columns;
}

test('one loud sample is seen at its place in a picture of any size', () => {
  for (const at of [0, 1, 63, 64, 100001, 5 * RATE - 1]) for (const pixels of [1, 40, 300, 3000]) {
    const click = new Float32Array(5 * RATE);
    click[at] = -.8;
    const p = picture([click], click.length, pixels), columns = drawn(p), low = Math.min(...columns.map(c => c[0]));
    assert.deepEqual([low, columns.findIndex(c => c[0] === low)], [-102, Math.floor(at / (64 * 2 ** p.table))], at + ' in ' + pixels);
  }
});

test('every pixel has one or two columns, as long as the sound has enough samples', () => {
  const noise = sound(20, sine(3000));
  for (const pixels of [130, 200, 999, 4000, 14999]) {
    const n = drawn(picture([noise], noise.length, pixels)).length;
    assert.ok(n >= pixels && n <= 2 * pixels + 1, pixels + ': ' + n);
  }
  assert.equal(drawn(picture([noise], noise.length, 1e6)).length, 15000, 'no more than one for 64 samples');
});

test('the upper and the lower half are the real ones, of both channels', () => {
  const up = sound(1, t => .5 + .25 * Math.sin(2 * Math.PI * 1000 * t)), down = sound(1, () => -.1);
  for (const [low, high] of drawn(picture([up], RATE, 300))) assert.deepEqual([low, high], [32, 95]);
  for (const [low, high] of drawn(picture([up, down], RATE, 300))) assert.deepEqual([low, high], [-13, 95]);
  // A bass note is a line that goes up and down when the picture is wide enough.
  const bass = drawn(picture([sound(1, sine(40))], RATE, 700));
  assert.ok(bass.some(c => c[0] > 100) && bass.some(c => c[1] < -100));
});

test('time in the picture is the time of the clip', () => {
  const a = sound(2, sine(500, .5)), half = picture([a], RATE, 300), twice = picture([a], 4 * RATE, 300);
  const width = p => Number(p.box.split(' ')[2]) / 2;
  assert.ok(Math.abs(width(half) - drawn(half).length) < 1, 'only the first second is shown');
  assert.ok(Math.abs(width(twice) / 2 - drawn(twice).length) < 1, 'nothing is drawn after the end of the sound');
});

test('silence is a thin line, a wrong or empty sound breaks nothing', () => {
  const quiet = picture([new Float32Array(RATE)], RATE, 300);
  for (const [low, high] of drawn(quiet)) assert.ok(high - low === 3 && low < 0 && high > 0);
  assert.ok(quiet.wave.join('').length < 40, 'a level stretch is one line');
  for (const [low, high] of drawn(picture([new Float32Array(RATE).fill(4)], RATE, 300))) assert.ok(low > 120 && high < 136, 'louder than full scale stays inside');
  assert.ok(drawn(picture([new Float32Array(RATE).fill(NaN)], RATE, 300)).every(c => c.every(Number.isFinite)));
  assert.deepEqual(picture([new Float32Array(0)], RATE, 300).wave, []);
  assert.equal(drawn(picture([new Float32Array(3)], 3, 300)).length, 1);
});

test('fades lower the wave and show their curve', () => {
  const a = sound(4, sine(2000)), level = { at: t => Math.min(1, 4 * t, (1 - t) / .001), end: 1, fadeIn: .25, fadeOut: 0 };
  const p = picture([a], a.length, 400, level), columns = drawn(p), at = part => columns[Math.floor(part * columns.length)][1];
  assert.ok(Math.abs(at(.125) - 64) < 3 && at(.3) === 127 && at(.9) === 127, [at(.125), at(.3)].join());
  assert.equal(p.fades.length, 1, 'a fade that is too short to be seen has no curve');
  const [{ curve, shade }] = p.fades, points = curve.slice(1).split('L').map(q => q.split(' ').map(Number)), width = Number(p.box.split(' ')[2]);
  assert.deepEqual([points[0], points.at(-1)], [[0, 136], [Math.round(width / 4), -136]], 'from silence at the bottom to full level at the top');
  assert.ok(shade.startsWith(curve) && shade.endsWith('V-136H0z'));
  // The clip is twice as long as its sound: the fade ends with the sound, in the middle.
  const [out] = picture([a], 2 * a.length, 400, { at: t => Math.min(1, (.5 - t) / .1), end: .5, fadeIn: 0, fadeOut: .1 }).fades;
  assert.match(out.curve, /^M\d+ -136L.* 136$/);
  assert.ok(out.shade.endsWith('V-136H' + out.curve.slice(1).split(' ')[0] + 'z'));
});

test('a long picture comes in pieces without a gap', () => {
  const a = sound(60, sine(700, .6)), p = picture([a], a.length, 12000), columns = drawn(p);
  assert.ok(p.wave.length > 20 && p.wave.every(path => path.length < 12000), p.wave.length + ' pieces');
  for (let i = 0; i < columns.length; i++) assert.ok(columns[i]?.[1] > 0, 'column ' + i);
  const starts = p.wave.map(path => parseInt(path.slice(1)));
  assert.deepEqual(starts.slice(0, 3), [0, 1024, 2048]);
});
