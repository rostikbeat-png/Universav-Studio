import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCurve, curveAt, curveLine, cutCurve, isCurve, isMixCurves, lineAt, lineWindow, openCurve, repeatCurve, swapCurve } from '../src/core/automation.ts';
import { copySectionToEnd, moveSectionBack } from '../src/core/clip-regions.ts';
import { deleteSection, insertBars, resizeSection } from '../src/core/section-edits.ts';

after(() => console.log('PASS automation curves: values, checks, sections, playback windows'));

const at = (...list) => list.map(([s, v]) => ({ s, v }));
const same = (a, b, map = s => s, to = 200) => {
  for (let s = .25; s < to; s += .5) assert.ok(Math.abs(curveAt(a, s) - curveAt(b, map(s))) < 1e-9, 's ' + s);
};

test('values between, before and after the points, and at a jump', () => {
  const c = at([8, 0], [16, 1], [16, .5], [32, .5]);
  assert.deepEqual([0, 8, 12, 16, 20, 99].map(s => curveAt(c, s)), [0, 0, .5, .5, .5, .5]);
  assert.equal(curveAt(c, 16, true), 1);
});

test('the server check is exact, a file is repaired', () => {
  assert.ok(isCurve(at([0, 0], [4, 1], [4, .5]), 0, 1));
  for (const bad of [null, [], {}, at([4, 0], [0, 0]), at([0, 2]), at([-1, 0]), at([9000, 0]), [{ s: 0, v: 0, x: 1 }], [{ s: 0, v: NaN }], [null],
    Array.from({ length: 2001 }, (_, s) => ({ s, v: 0 }))]) assert.equal(isCurve(bad, 0, 1), false);
  assert.deepEqual(cleanCurve([{ s: 8, v: 3 }, null, { s: 'x', v: 1 }, { s: -4, v: .5, more: 1 }], 0, 1), at([0, .5], [8, 1]));
  assert.equal(cleanCurve([{}], 0, 1), undefined);
  assert.ok(isMixCurves({ vol: at([0, 1.5]) }) && isMixCurves({ pan: at([0, -1]) }));
  for (const bad of [{}, [], { vol: [] }, { gain: at([0, 1]) }, { vol: at([0, 1.6]) }]) assert.equal(isMixCurves(bad), false);
});

test('a curve keeps its shape when parts of the song change places', () => {
  const c = at([8, .2], [40, 1], [100, .4]), moved = swapCurve(c, 16, 32, 80, 160);
  same(c, moved, s => s < 16 || s >= 80 ? s : s < 32 ? s + 48 : s - 16);
  assert.deepEqual(swapCurve(moved, 16, 64, 80, 160), c, 'back again there are no extra points');
  const open = openCurve(c, 20, 16);
  same(c, open, s => s < 20 ? s : s + 16);
  for (const s of [21, 30, 35]) assert.ok(Math.abs(curveAt(open, s) - curveAt(c, 20)) < 1e-9, 'new time holds the value');
  assert.deepEqual(openCurve(c, 120, 16), c);
  same(cutCurve(c, 48), c, s => s, 48);
  assert.ok(cutCurve(c, 48).every(p => p.s <= 48));
  const twice = repeatCurve(c, 16, 48, 128);
  same(c, twice, s => s, 128);
  for (let s = 16.5; s < 48; s++) assert.ok(Math.abs(curveAt(twice, s + 112) - curveAt(c, s)) < 1e-9);
});

const song = () => ({ sections: [{ id: 'i', start: 0, bars: 2 }, { id: 'v', start: 2, bars: 3 }, { id: 'h', start: 5, bars: 1 }], lyrics: {},
  tracks: [{ notes: [], takes: [], auto: {}, rack: [{ id: 'verb', v: .3, on: true, curve: at([0, 0], [96, 1]) }], curves: { vol: at([32, 0], [80, 1]) } },
    { notes: [], takes: [], auto: {}, rack: [] }],
  master: { vol: 1, rack: [], curves: { pan: at([0, -1], [32, 1]) } } });

test('sections take the curves of tracks, effects and the master with them', () => {
  const plain = song(), x = song();
  delete plain.tracks[0].curves; delete plain.tracks[0].rack[0].curve; delete plain.master.curves;
  const before = structuredClone(x);
  moveSectionBack(x, 1);
  const move = s => s < 32 ? s + 48 : s < 80 ? s - 32 : s;
  same(before.tracks[0].curves.vol, x.tracks[0].curves.vol, move, 96);
  same(before.tracks[0].rack[0].curve, x.tracks[0].rack[0].curve, move, 96);
  same(before.master.curves.pan, x.master.curves.pan, move, 96);
  moveSectionBack(x, 1);
  assert.deepEqual(x, before);

  insertBars(x, 1, 'b', 2);
  same(before.tracks[0].curves.vol, x.tracks[0].curves.vol, s => s < 32 ? s : s + 32, 96);
  assert.equal(curveAt(x.master.curves.pan, 50), 1);
  deleteSection(x, 1);
  same(before.tracks[0].curves.vol, x.tracks[0].curves.vol, s => s, 96);
  same(before.tracks[0].rack[0].curve, x.tracks[0].rack[0].curve, s => s, 96);

  deleteSection(x, 1);
  assert.ok(Math.abs(curveAt(x.tracks[0].rack[0].curve, 40) - curveAt(before.tracks[0].rack[0].curve, 88)) < 1e-9);
  const y = song();
  resizeSection(y, 1, 5);
  same(before.tracks[0].curves.vol, y.tracks[0].curves.vol, s => s < 80 ? s : s + 32, 96);
  resizeSection(y, 1, 1);
  same(before.tracks[0].rack[0].curve, y.tracks[0].rack[0].curve, s => s, 48);
  const z = song();
  copySectionToEnd(z, 1);
  assert.ok(Math.abs(curveAt(z.tracks[0].curves.vol, 96 + 10) - curveAt(before.tracks[0].curves.vol, 42)) < 1e-9);

  // A song without curves gets none.
  moveSectionBack(plain, 1); insertBars(plain, 1, 'b', 2); deleteSection(plain, 0); copySectionToEnd(plain, 0);
  assert.ok(!JSON.stringify(plain).includes('curve'));
});

test('playback in small windows draws the same lines as one window', () => {
  const c = at([3, 0], [10, 1], [10, .2], [30, .9]), map = v => 1 / (1 + v), line = curveLine(c, .125, map, 1);
  const whole = [{ s: 0, y: lineAt(line, 0) }, ...lineWindow(line, 0, 40)];
  let parts = [{ s: 0, y: lineAt(line, 0) }];
  for (let s = 0; s < 40; s += .37) parts.push(...lineWindow(line, s, Math.min(40, s + .37)));
  for (let s = 0; s < 40; s += .1) {
    assert.ok(Math.abs(lineAt(whole, s) - lineAt(parts, s)) < 1e-9);
    if (s < 9.9 || s > 10.1) assert.ok(Math.abs(lineAt(whole, s) - map(curveAt(c, s))) < 2e-3);
  }
  assert.ok(line.every((p, i) => !i || p.s >= line[i - 1].s));
  assert.ok(Math.abs(lineAt(line, 10 + .003 / .125) - map(.2)) < 1e-9, 'a jump takes 3 ms');
  assert.deepEqual(curveLine(at([0, 1], [8, 0]), .125, v => v), [{ s: 0, y: 1 }, { s: 8, y: 0 }], 'a straight parameter needs no extra points');
});
