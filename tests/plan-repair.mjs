import assert from 'node:assert/strict';
import { repairActions, validateActions } from '../server/action-protocol.ts';
import { repairBlueprint, repairMix, repairParts } from '../server/plan-repair.ts';
import { trackRole, validateBlueprint, validateMix } from '../src/mix-plan.mjs';
import { validateParts } from '../src/core/part-options.ts';
import { project } from './project.mjs';
import { blueprint } from './ai-fixture.mjs';

const x = structuredClone(project);
x.sections = [{ id: 'i', start: 0, bars: 4 }, { id: 'h', start: 4, bars: 8 }];
x.tracks[0].inst = 'drum'; x.tracks[6].inst = 'audio';
assert.deepEqual(x.tracks.map(trackRole), ['drums', 'bass', 'chords', 'lead', 'atmosphere', 'lead', 'recording']);

// The model has its own names of the actions. Every one comes back as an action of the studio.
const run = (actions, skipped = [], song = x) => {
  const plan = repairActions({ actions, skipped }, song);
  return validateActions(plan, song);
};
const same = (sent, wanted) => assert.deepEqual(run([sent]), { actions: [wanted], skipped: [] });
same({ op: 'mix_gain', track: 2, value: 120 }, { op: 'mix', track: 2, field: 'gain', value: 120 });
same({ op: 'mix_gain', track: 'master', value: 90 }, { op: 'mix', track: 'master', field: 'gain', value: 90 });
same({ op: 'mix_pan', track: 2, value: -20 }, { op: 'mix', track: 2, field: 'pan', value: -20 });
same({ op: 'mix_set', track: 2, field: 'mute', value: true }, { op: 'mix', track: 2, field: 'mute', value: true });
same({ op: 'fx_eq', track: 2, value: -3, on: true }, { op: 'fx', track: 2, effect: 'eq', value: -3, on: true });
same({ op: 'fx_set', track: 2, effect: 'verb', value: 40, on: true }, { op: 'fx', track: 2, effect: 'verb', value: 40, on: true });
same({ op: 'fx_limit', track: 'master', value: 90, on: true }, { op: 'fx', track: 'master', effect: 'limit', value: 90, on: true });
same({ op: 'section_move', section: 1, to: 2 }, { op: 'section', action: 'move', section: 1, to: 2 });
same({ op: 'section_copy', section: 2, to: 3, variation: 'none' }, { op: 'section', action: 'copy', section: 2, to: 3, variation: 'none' });
same({ op: 'section_remove', section: 1 }, { op: 'section', action: 'remove', section: 1 });
same({ op: 'section_resize', section: 2, bars: 12 }, { op: 'section', action: 'resize', section: 2, bars: 12 });
same({ op: 'section_insert', to: 1, bars: 4, kind: 'intro' }, { op: 'section', action: 'insert', to: 1, bars: 4, kind: 'intro' });
same({ op: 'section_kind', section: 1, kind: 'verse' }, { op: 'section', action: 'kind', section: 1, kind: 'verse' });
same({ op: 'quantize', track: 2, from: 1, to: 4, grid: '1/32' }, { op: 'quantize', track: 2, from: 1, to: 4, grid: 0.5 });
same({ op: 'clip', action: 'copy', track: 2, bar: 1, to: 5 }, { op: 'clip', action: 'copy', track: 2, bar: 1, to: 5 });
// The names of the studio itself also pass.
same({ op: 'mix', track: 2, field: 'gain', value: 65 }, { op: 'mix', track: 2, field: 'gain', value: 65 });

// Small slips.
same({ op: 'mix_gain', track: '2', value: '150' }, { op: 'mix', track: 2, field: 'gain', value: 135 });
same({ op: 'mix_set', track: 2, field: 'Mute', value: 'false', why: 'x' }, { op: 'mix', track: 2, field: 'mute', value: false });
same({ op: 'dropout', track: 1, from: 5, to: 99, action: 'drop' }, { op: 'dropout', track: 1, from: 5, to: 12, action: 'drop' });
// A track or a bar that does not exist is never replaced by another one.
const gain = { op: 'mix', track: 2, field: 'gain', value: 65 };
for (const bad of [{ op: 'mix_gain', track: 9, value: 50 }, { op: 'mix_gain', track: 0, value: 50 }, { op: 'mix_gain', track: 1.5, value: 50 },
  { op: 'mix_gain', track: 2 }, { op: 'dropout', track: 1, from: 13, to: 14, action: 'drop' }, { op: 'kit', track: 2, kit: 1 }, { op: 'erase_all' }, null, 'x'])
  assert.deepEqual(run([gain, bad]), { actions: [gain], skipped: ['unsupported'] }, JSON.stringify(bad));
const guarded = structuredClone(x); guarded.tracks[2].lock = true;
assert.deepEqual(run([gain, { op: 'mix_gain', track: 3, value: 50 }, { op: 'tempo', value: 90 }], ['lyrics'], guarded),
  { actions: [gain], skipped: ['lyrics', 'locked'] });
// Bars are counted after every section action, so a lost one takes the bars that follow with it.
assert.deepEqual(run([{ op: 'section_remove', section: 7 }, { op: 'dropout', track: 1, from: 1, to: 2, action: 'drop' }, { op: 'mix_gain', track: 2, value: 65 }]),
  { actions: [gain], skipped: ['unsupported'] });
assert.deepEqual(run([{ op: 'section_remove', section: 2 }, { op: 'dropout', track: 1, from: 1, to: 12, action: 'drop' }]).actions[1].to, 4);
assert.deepEqual(run(Array(14).fill(gain)).actions.length, 12);
assert.deepEqual(run(Array(14).fill(gain)).skipped, ['too_many']);
assert.deepEqual(run([]), { actions: [], skipped: ['unclear'] });
assert.deepEqual(run([], ['new_notes', 'poem']), { actions: [], skipped: ['new_notes'] });
// Nothing usable is not a plan.
for (const bad of [null, [], 'x', {}, { actions: [] }, { actions: 'x', skipped: [] }, { actions: [{ op: 'erase_all' }], skipped: [] }])
  assert.throws(() => validateActions(repairActions(bad, x), x));

// Mix: the last value of one setting, no locked or missing tracks.
assert.deepEqual(validateMix(repairMix({ edits: [{ index: 2, action: 'gain', value: 10 }, { index: '2', action: 'gain', value: 130 },
  { index: 3, action: 'gain', value: 5 }, { index: 9, action: 'pan', value: 5 }, { index: 2, action: 'mute', value: 'true' }] }, guarded), guarded),
{ edits: [{ index: 2, action: 'gain', value: 100 }, { index: 2, action: 'mute', value: true }] });
for (const bad of [null, {}, { edits: [] }, { edits: [null] }, { edits: [{ index: 3, action: 'gain', value: 5 }] }, { edits: [{ index: 2, action: 'gain', value: 5 }], html: 'x' }])
  assert.throws(() => validateMix(repairMix(bad, guarded), guarded));

// New track.
assert.deepEqual(validateBlueprint(repairBlueprint({ ...blueprint, genre: ' Dark Trap', tempo: '220', bars: 40 })),
  { ...blueprint, genre: 'dark trap', tempo: 180, bars: 32 });
// A model names the instrument instead of its role, and flats instead of sharps.
assert.deepEqual(validateBlueprint(repairBlueprint({ ...blueprint, key: 'Bb', mode: 'Minor', intro: { energy: 'Low', focus: 'piano' }, main: { energy: 'very high', focus: '808 bass' }, outro: { energy: 'mid', focus: 'vocals' } })),
  { ...blueprint, key: 'A#', mode: 'minor', intro: { energy: 'low', focus: 'chords' }, main: { energy: 'high', focus: 'bass' }, outro: { energy: 'medium', focus: 'lead' } });
for (const bad of [null, {}, { ...blueprint, intro: 'piano' }, { ...blueprint, main: { focus: 'bass', energy: 'low', url: 'x' } }, { ...blueprint, genre: 'polka' }, { ...blueprint, key: 'H' }, { ...blueprint, url: 'x' }])
  assert.throws(() => validateBlueprint(repairBlueprint(bad)));

// Parts.
const bass = { track: 2, role: 'bass', from: 1, to: 1, mode: 'add' }, drums = { ...bass, track: 1, role: 'drums' };
const parts = (options, part) => validateParts(repairParts({ options }, x, part), x, part).options;
assert.deepEqual(parts([
  { feel: 'simple', notes: [['0', 69, 99, 200], [0, 57, 2, 10], [4, 33, 0, 0], [16, 33, 1, 90], [2, 33], [3, 200, 1, 90], [-1, 33, 1, 90]] },
  { feel: 'funky', notes: [[0, 57, 1, 90], [4, 33, 1, 90]] },
  { feel: 'simple', notes: [[8, 12, 2, 90]] },
], bass), [{ feel: 'simple', notes: [[0, 57, 16, 127], [4, 33, 1, 1]] }, { feel: 'groovy', notes: [[8, 24, 2, 90]] }]
  .map((o, i) => i ? { ...o, feel: 'simple' } : o));
// Missing drum sounds become the nearest ones, others go.
assert.deepEqual(parts([{ feel: 'busy', notes: [[0, 35, 1, 90], [4, 40, 1, 90], [6, 44, 1, 60], [8, 3, 1, 90]] }], drums)[0].notes,
  [[0, 36, 1, 90], [4, 38, 1, 90], [6, 42, 1, 60]]);
for (const bad of [null, {}, { options: [] }, { options: [{ feel: 'busy', notes: [[99, 33, 1, 1]] }] }, { options: [{ feel: 'calm', notes: [[0, 33, 1, 1]], url: 'x' }] }])
  assert.throws(() => validateParts(repairParts(bad, x, bass), x, bass));
console.log('PASS answers of models: names of actions, small slips, lost sections, locked and missing tracks, octaves, drum sounds, nothing usable is refused');
