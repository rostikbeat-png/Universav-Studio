import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { nextPart, songPlace, strongestHit } from '../src/core/song-moments.ts';
import { createScheduleIndex } from '../src/core/schedule-index.ts';

after(() => console.log('PASS song moments: the place on the page clock, loops, count-in, every hit once, the strongest one'));

const way = (changes = {}) => ({ from: 0, first: 0, end: 64, loops: false, step: 100, ...changes });

test('the place follows the clock, waits during a count-in and goes round in a loop', () => {
  assert.equal(songPlace(way({ from: 8 }), 1000, 1250), 10.5);
  assert.equal(songPlace(way({ from: 8 }), 1000, 800), 6, 'before the first sound');
  const loop = way({ from: 40, first: 32, end: 48, loops: true });
  assert.deepEqual([1700, 1800, 1900, 3400, 3500].map(now => songPlace(loop, 1000, now)), [47, 32, 33, 32, 33]);
});

// Looks at the song again and again and writes down what is shown.
function shown(notes, path, { swing = 0, began = 0, looks }) {
  const index = createScheduleIndex([{ notes }]), out = [];
  let seen = path.from;
  for (const time of looks) {
    const part = nextPart(path, seen, songPlace(path, began, time), .12);
    seen = part[1];
    const hit = part[1] > part[0] && strongestHit(notes, index.candidates(notes, ...part, swing), swing, part);
    if (hit) out.push(hit.at);
  }
  return out;
}
const every = (ms, until, from = 0) => Array.from({ length: Math.floor((until - from) / ms) }, (_, i) => from + i * ms);
const beat = (length, by = 1) => Array.from({ length }, (_, i) => ({ s: i * by, n: 60, v: .8 }));

test('every note is shown once, however often one looks', () => {
  for (const ms of [7, 28, 90]) assert.deepEqual(shown(beat(40), way(), { looks: every(ms, 4050) }), beat(40).map(n => n.s), ms + ' ms');
});

test('swing moves the odd steps, a count-in shows nothing early', () => {
  assert.deepEqual(shown(beat(6), way(), { swing: .25, looks: every(20, 700) }), [0, 1.25, 2, 3.25, 4, 5.25]);
  const early = every(20, 1480);
  assert.deepEqual(shown(beat(6), way(), { began: 1500, looks: early }), []);
  assert.deepEqual(shown(beat(6), way(), { began: 1500, looks: [...early, 1490, 1500] }), [0]);
});

test('a loop shows its first note in every lap and nothing behind its end', () => {
  const loop = way({ from: 4, first: 0, end: 8, loops: true });
  assert.deepEqual(shown(beat(20, 4), loop, { looks: every(28, 2000) }), [4, 0, 4, 0, 4]);
  assert.deepEqual(shown(beat(20, 4), way({ end: 8 }), { looks: every(28, 2000) }), [0, 4]);
});

test('notes of the time in the background are not shown afterwards', () => {
  assert.deepEqual(shown(beat(60), way(), { looks: [0, 50, 4005, 4110] }), [0, 41]);
});

test('the strongest note counts, a muted one does not, a pitch can be asked for', () => {
  const notes = [{ s: 0, n: 42, v: .9 }, { s: 0, n: 36, v: .5 }, { s: .5, n: 36, v: .6 }, { s: .2, n: 42, v: 1, muted: true }, { s: 1, n: 36, v: 1 }];
  const hit = pitch => strongestHit(notes, notes.keys(), 0, [0, 1], pitch);
  assert.deepEqual([hit(), hit(36), hit(38)], [{ at: 0, force: .9 }, { at: .5, force: .6 }, null]);
  assert.equal(strongestHit(notes, [7], 0, [0, 1]), null, 'a note that is gone');
});
