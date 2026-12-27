import assert from 'node:assert/strict';
import { createComposer, grooves, progress } from '../src/core/composition.ts';
import { bars, secAt } from '../src/core/project-time.ts';
import { mid, sections, schemes } from '../src/core/music-theory.ts';

const compose = createComposer({
  bars, secAt, mid,
  clamp: (n, lo, hi) => Math.max(lo, Math.min(n, hi)),
  range: n => Array.from({length:n}, (_, i) => i),
  uniq: values => [...new Set(values)],
});

for (let i = 0; i < 30; i++) {
  const scheme = i % schemes.length;
  const length = [1, 6, 7, 16, 31][i % 5];
  const project = {
    key: i % 12, mode: i % 2 ? 'minor' : 'major',
    groove: i % grooves.length, harm: i % progress.length, form: i % 5,
    variant: i, dna: [90, 50, 80, 20, 40], scheme, sections: sections(scheme, length),
    tracks: Array.from({length:8}, () => ({notes:[]})),
  };
  compose(project, i);
  const first = structuredClone(project);
  assert.ok(first.tracks[3].notes.length > 0);
  for (const {notes} of first.tracks) {
    for (const {s, n, d, v} of notes) {
      assert.ok(Number.isInteger(n) && n >= 0 && n <= 127);
      assert.ok(s >= 0 && d > 0 && s + d <= length * 16);
      assert.ok(v > 0 && v <= 1);
    }
  }
  compose(project, i);
  assert.deepEqual(project, first);
  const locked = i % 6;
  for (const index of [locked, 6, 7]) {
    const track = project.tracks[index];
    track.lock = index === locked;
    track.notes = [{s:0, n:65, d:1, v:0.5}];
    first.tracks[index] = structuredClone(track);
  }
  compose(project, i);
  assert.deepEqual(project, first);
}
console.log('PASS composition seeds, note limits, locked and additional tracks');
