import assert from 'node:assert/strict';
import { createScheduleIndex } from '../src/core/schedule-index.ts';
import { schedule } from '../src/audio.js';

const note = (s, n = 60) => ({ s, n, v: .6, d: .5 });
const notes = Array.from({ length: 313 }, (_, i) => note(((i * 193) % 929) / 8));
notes.push(note(3), note(4), note(3.999), note(3), note(7), note(0));
const index = createScheduleIndex([{ notes }]);
const order = [...notes];
const onset = (n, swing) => n.s + (Number.isInteger(n.s) && n.s % 2 ? swing : 0);

function compare(start, end, swing) {
  const audible = n => !n.muted && onset(n, swing) >= start && onset(n, swing) < end;
  const expected = notes.flatMap((n, i) => audible(n) ? [i] : []);
  const selected = [...index.candidates(notes, start, end, swing)].filter(i => audible(notes[i]));
  assert.deepEqual(selected, expected, JSON.stringify({ start, end, swing }));
}

for (const swing of [-.25, 0, .35, 1, 1.25]) {
  for (const [a, b] of [[0, 1], [3, 4], [4, 4.001], [3.99, 4.01], [7, 9], [0, 128], [88, 88]])
    compare(a, b, swing);
  for (let i = 0; i < 480; i++) compare(i / 4, (i + 1) / 4, swing);
}
assert.ok(order.every((n, i) => notes[i] === n), 'the document must not be sorted or copied');
notes[0].s = 12;
index.invalidate(notes);
compare(12, 12.1, 0);
notes.push(note(24));
compare(24, 24.2, 0);
notes.pop();
compare(24, 24.2, 0);
assert.deepEqual([...index.candidates([], 0, 1)], []);
assert.deepEqual([...index.candidates([note(1)], 1, 2)], [0]);
console.log('PASS unsorted notes, fractional positions, swing, boundaries, wide windows and live changes');

// Ducking uses raw kick times, even when swing delays the corresponding voice.
// Mute all other notes so this checks scheduling without creating Web Audio nodes.
const drums = Array.from({ length: 60 }, (_, i) => note(i, 36));
drums[7].muted = true;
const tracks = [drums, [], []].map((notes, i) => ({ notes, auto: {}, inst: 'drum', duck: i / 4 }));
const p = { bpm: 120, tracks, swing: .5, sections: [{ start: 0, bars: 4 }] };
const events = [];
const strips = tracks.map((t, i) => i === 0 ? null : ({
  auto: { gain: { setValueAtTime() {} } },
  duck: { gain: {
    setValueAtTime: (level, at) => events.push([i, level, at]),
    setTargetAtTime: (level, at, duration) => events.push([i, level, at, duration]),
  } },
}));
const bus = { strips, aligned: .04 };
function scheduleKicks(lookup) {
  events.length = 0;
  for (const start of [3, 7])
    schedule(null, p, bus, start, start + .25, 1, false, false, 16, lookup);
  return [...events];
}
const direct = scheduleKicks(null);
assert.deepEqual(direct, [1, 2].flatMap(i => [
  [i, 1 - i / 4 * .82, 1.04], [i, 1, 1.04 + .018, .062],
]));
assert.deepEqual(scheduleKicks(createScheduleIndex(tracks)), direct);
console.log('PASS shared kick times, delay compensation, muted kicks and independent ducking levels');

// Seeking inside a section applies its current gain once. The next boundary is
// scheduled once per strip, including zero gain and the default for a missing key.
const sections = [{ start: 0, bars: 2 }, { start: 2, bars: 1 }, { start: 3, bars: 1 }];
const lanesForGain = [ { 0: .6, 2: 0 }, { 2: .4 } ].map(auto => ({ auto, notes: [] }));
const changes = [];
const gainBus = { aligned: .04, strips: lanesForGain.map((_, i) => ({
  auto: { gain: { setValueAtTime: (level, at) => changes.push([i, level, at]) } },
})) };
schedule(null, {bpm: 120, tracks: lanesForGain, sections}, gainBus, 31, 48, 1, true);
assert.deepEqual(changes, [[0, .6, 1.04], [0, 0, 1.165], [1, 1, 1.04], [1, .4, 1.165]]);
console.log('PASS gain automation on seek, exact section boundaries and delay compensation');

// Bound work by candidate count instead of a wall-clock assertion on a busy machine.
const lanes = Array.from({ length: 60 }, () => ({
  notes: Array.from({ length: 984 }, (_, k) => note(k * 1024 / 984)),
}));
const large = createScheduleIndex(lanes);
let visits = 0;
for (let i = 0; i < 60; i++) {
  const start = 256 + i * .224;
  for (const lane of lanes) visits += [...large.candidates(lane.notes, start, start + .224, .18)].length;
}
assert.ok(visits / 60 < 600, 'ordinary playback should visit under 1% of the notes');
console.log('PASS 59,040 notes, average candidates per playback window:', visits / 60);
