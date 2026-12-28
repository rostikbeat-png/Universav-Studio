import assert from 'node:assert/strict';
import { containsBar, copySectionToEnd, moveSectionBack, splitAudioClip, trackRegions } from '../src/core/clip-regions.ts';

const note = (bar, extra = {}) => ({ n: 60, s: bar * 16, d: 4, v: .7, ...extra });
const sections = [{ id: 'i', start: 0, bars: 4 }, { id: 'v', start: 4, bars: 4 }];

// Clips from notes: neighbouring bars join, a section border and a saved clip separate them.
const regions = (notes, saved) => trackRegions({ notes, regions: saved }, sections).map(r => [r.start, r.bars]);
assert.deepEqual(regions([]), []);
assert.deepEqual(regions([note(0), note(1), note(3), note(4)]), [[0, 2], [3, 1], [4, 1]]);
assert.deepEqual(regions([note(0), note(1), note(2)], [{ start: 1, bars: 1 }]), [[0, 1], [1, 1], [2, 1]]);
assert.deepEqual(regions([], [{ start: 2, bars: 9 }]), [[2, 2]], 'a saved clip ends with its section');
for (const damaged of [null, 'x', 7, [null, {}, { start: .5, bars: 1 }, { start: 1, bars: 0 }, { start: 1, bars: '2' }]])
  assert.deepEqual(regions([note(5)], damaged), [[5, 1]], 'damaged clips of a file are ignored');
assert.deepEqual([1, 2, 3, 4].map(b => containsBar({ start: 2, bars: 2 }, b)), [false, true, true, false]);

// Cutting an audio clip keeps every second of the file exactly once.
const clip = { n: 60, s: 16, d: 16, v: 1, src: 'a', from: 1, to: 3, fadeIn: .5, fadeOut: .7 };
const left = { ...clip }, right = splitAudioClip(left, 20, .125);
assert.deepEqual(left, { ...clip, d: 4, to: 1.5, fadeOut: .006 });
assert.deepEqual(right, { ...clip, s: 20, d: 12, from: 1.5, fadeIn: .003 });
const back = { ...clip, rev: true }, rest = splitAudioClip(back, 20, .125);
assert.deepEqual([back.from, back.to, rest.from, rest.to], [2.5, 3, 1, 2.5]);
const whole = { n: 60, s: 0, d: 16, v: 1, src: 'a' }, half = splitAudioClip(whole, 8, .125);
assert.deepEqual([whole.from, whole.to, half.from, half.to], [undefined, 1, 1, undefined], 'length comes from the tempo');

// Moving a section moves everything that starts in it.
const song = () => {
  const shared = note(5);
  return { sections: [{ id: 'i', start: 0, bars: 2 }, { id: 'v', start: 2, bars: 3 }, { id: 'h', start: 5, bars: 1 }],
    lyrics: { 0: 'one', 2: 'two', 5: 'three' },
    tracks: [{ notes: [note(0), note(1), note(2), note(4), shared], takes: [shared], auto: { 0: .5, 2: .8 }, regions: [{ start: 0, bars: 2 }, { start: 2, bars: 3 }] },
      { notes: [note(3)], takes: [], auto: {} }] };
};
const moved = song();
moveSectionBack(moved, 1);
assert.deepEqual(moved.sections, [{ id: 'v', start: 0, bars: 3 }, { id: 'i', start: 3, bars: 2 }, { id: 'h', start: 5, bars: 1 }]);
assert.deepEqual(moved.tracks[0].notes.map(n => n.s / 16), [3, 4, 0, 2, 5], 'a note that is also a take moves once');
assert.deepEqual(moved.tracks[0].regions, [{ start: 3, bars: 2 }, { start: 0, bars: 3 }]);
assert.deepEqual(moved.tracks[0].auto, { 0: .8, 3: .5 });
assert.deepEqual(moved.lyrics, { 0: 'two', 3: 'one', 5: 'three' });
assert.deepEqual([moved.tracks[1].notes[0].s, 'regions' in moved.tracks[1]], [16, false]);
moveSectionBack(moved, 1);
assert.deepEqual(moved, song(), 'moving back twice gives the same song');

const longer = song();
copySectionToEnd(longer, 1);
assert.deepEqual(longer.sections.at(-1), { id: 'v', start: 6, bars: 3 });
assert.deepEqual(longer.tracks[0].notes.map(n => n.s / 16), [0, 1, 2, 4, 5, 6, 8]);
assert.deepEqual(longer.tracks[0].regions.at(-1), { start: 6, bars: 3 });
assert.deepEqual([longer.lyrics[6], longer.tracks[1].notes.length], ['two', 2]);
assert.deepEqual([longer.tracks[0].auto, longer.tracks[1].auto], [{ 0: .5, 2: .8, 6: .8 }, {}], 'the copy has the volume of its section');

console.log('PASS clip regions, audio clip cut in both directions, moving and repeating sections');
