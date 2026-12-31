import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { clipFades, clipPlacement, crossEnvelope, markCrossfades } from '../src/core/crossfade.ts';
import { splitAudioClip } from '../src/core/clip-regions.ts';

after(() => console.log('PASS crossfades of audio clips: placement, flags, equal power'));

const clip = (s, d, more = {}) => ({ n: 60, s, d, v: 1, src: 'u1', ...more });

test('where a clip may go', () => {
  const a = clip(0, 16), b = clip(16, 16), c = clip(48, 8), notes = [a, b, c];
  const place = (s, d, copy) => clipPlacement(notes, c, s, d, copy);
  assert.equal(place(48), 'free', 'the clip is not in its own way');
  assert.equal(place(32), 'free', 'clips that touch do not overlap');
  assert.equal(place(28), 'cross');
  assert.equal(place(20), 'blocked', 'inside another clip');
  assert.equal(place(12), 'cross', 'out of one neighbour and into the other');
  assert.equal(place(10, 40), 'blocked', 'it covers a clip');
  assert.equal(place(50, 8, true), 'cross');
  assert.equal(place(48, 8, true), 'blocked', 'a copy exactly on the original');
  assert.equal(clipPlacement([clip(0, 15), clip(14, 10)], c, 13, 20), 'blocked', 'three clips at once in 14-15');
  // The end of the first clip already fades into the second one.
  assert.equal(clipPlacement([clip(0, 16), clip(12, 16, { cross: true })], c, 14, 20), 'blocked');
});

test('flags follow the overlaps of the edited clip only', () => {
  const a = clip(0, 16), b = clip(12, 16), old = [clip(100, 16), clip(110, 16)], notes = [a, b, ...old];
  markCrossfades(notes, b);
  assert.ok(b.cross && !old[1].cross && !('cross' in a));
  assert.deepEqual([...clipFades(notes)], [[a, { crossOut: 4 }], [b, { crossIn: 4 }]]);
  b.s = 16;
  markCrossfades(notes, b);
  assert.ok(!('cross' in b));
  assert.equal(clipFades(notes), undefined, 'overlaps of older projects sound together as before');
  a.s = 24;
  markCrossfades(notes, a);
  assert.ok(a.cross && !b.cross, 'the later clip has the flag');
  assert.equal(clipFades([clip(0, 16), clip(12, 16, { cross: true, muted: true })]), undefined);
});

test('a cut clip fades in only in its first part', () => {
  const a = clip(0, 16), b = clip(12, 16, { cross: true }), right = splitAudioClip(b, 20, .125);
  assert.ok(b.cross && !('cross' in right));
  assert.deepEqual([...clipFades([a, b, right]).keys()], [a, b]);
});

test('both levels together keep the power, also after a seek into the fade', () => {
  const level = (points, t) => {
    const k = points.findIndex(p => p.t > t);
    if (k < 1) return points.at(k < 0 ? -1 : 0).g;
    const a = points[k - 1], b = points[k];
    return a.g + (b.g - a.g) * (t - a.t) / (b.t - a.t);
  };
  const out = { length: 4, fadeIn: .003, fadeOut: .006, crossOut: 1 }, into = { length: 5, fadeIn: .003, fadeOut: .006, crossIn: 1 };
  const a = crossEnvelope(out, 0, 4), b = crossEnvelope(into, 0, 5), late = crossEnvelope(into, .4, 4.6);
  for (let t = .01; t < .99; t += .01) {
    assert.ok(Math.abs(level(a, 3 + t) ** 2 + level(b, t) ** 2 - 1) < .003, 't ' + t);
    if (t > .41) assert.ok(Math.abs(level(late, t - .4) - level(b, t)) < .001);
  }
  assert.equal(level(a, 2), 1);
  assert.ok(a[0].g === 0 && a.at(-1).g < 1e-9 && b[0].g === 0 && b.at(-1).g < 1e-9 && late[0].g === 0);
  assert.ok(late[1].t <= .003 + 1e-9, 'a start in the middle opens within 3 ms');
  for (const p of [a, b, late]) assert.ok(p.every((q, i) => q.g >= 0 && q.g <= 1 && (!i || q.t >= p[i - 1].t)));
});
