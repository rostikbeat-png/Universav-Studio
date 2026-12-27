import assert from 'node:assert/strict';
import { bars, unit, secAt, projectSecs, projectCycleRange } from '../src/core/project-time.ts';

const sections = Object.freeze([
  Object.freeze({ id: 'i', start: 0, bars: 2 }),
  Object.freeze({ id: 'v', start: 2, bars: 5 }),
  Object.freeze({ id: 'h', start: 7, bars: 1 }),
]);
const project = Object.freeze({ bpm: 120, sections });
assert.equal(bars(project), 8);
assert.equal(unit(project), 0.125);
assert.equal(projectSecs(project), 16);
assert.equal(projectSecs({ ...project, bpm: 60 }), 32);
assert.equal(secAt(project, 1.99), sections[0]);
assert.equal(secAt(project, 2), sections[1]);
assert.equal(secAt(project, 6.99), sections[1]);
assert.equal(secAt(project, 7), sections[2]);
assert.equal(secAt(project, 8), sections[2]);
assert.equal(secAt({ sections: [] }, 0), undefined);

for (const mode of ['bar', 'section', 'range', 'project']) {
  assert.deepEqual(projectCycleRange(project, 3, false, mode, [2, 4]), [0, 128]);
}
assert.deepEqual(projectCycleRange(project, 3, true, 'project', null), [0, 128]);
assert.deepEqual(projectCycleRange(project, 3, true, 'section', null), [32, 112]);
assert.deepEqual(projectCycleRange(project, 3, true, 'bar', null), [48, 64]);
assert.deepEqual(projectCycleRange(project, 3, true, 'range', [2, 4]), [16, 64]);
assert.deepEqual(projectCycleRange(project, 3, true, 'range', [1, 1]), [0, 16]);
// A shortened project can leave either end of a previously selected loop out of range.
assert.deepEqual(projectCycleRange(project, 3, true, 'range', [6, 12]), [80, 128]);
assert.deepEqual(projectCycleRange(project, 3, true, 'range', [9, 12]), [112, 128]);
console.log('PASS project timing, section identity and bounds, loop modes and shortened ranges');
