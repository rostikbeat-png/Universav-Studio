import assert from 'node:assert/strict';
import { fallbackGenre, followSections, parseKey, parseRequest, patterns, ruleEdits, transpose } from '../src/core/producer-plan.ts';
import { rand } from '../src/core/composition.ts';
import { originalGenres } from '../src/mix-plan.mjs';

// Tempo, key, length and style in both languages.
const request = (q, wanted) => {
  const found = parseRequest(q);
  assert.deepEqual(Object.fromEntries(Object.keys(wanted).map(k => [k, found[k]])), wanted, q);
};
request('Створи темний треп 140 bpm F# minor 32 такти', { fresh: true, style: 0, bpm: 140, key: { key: 6, mode: 'minor' }, length: 32, seconds: null });
request('generate lo-fi, bpm 78, Bb major, 2:30', { fresh: true, style: 5, bpm: 78, key: { key: 10, mode: 'major' }, length: null, seconds: 150 });
request('хаус 124 уд/хв', { fresh: true, style: 8, bpm: 124, key: {} });
request('темніший дріл', { fresh: false, style: 1 });
request('додай бас', { fresh: false, style: -1, bpm: 0, key: {}, length: null, seconds: null });
request('0 bars', { length: 0 });
request('', { fresh: false, style: -1, bpm: 0, key: {}, length: null, seconds: null });
assert.equal(patterns.length, 15);
// Fragments inside Ukrainian and English words must never turn an edit into a new song.
const edits = [
  'зміни мелодію у попередньому такті', 'зміни мелодію на крок вище',
  'new melody with average velocity', 'new melody with popular rhythms',
  'new melody for the warehouse scene', 'new melody with a bootstrap sample',
];
assert.deepEqual(edits.filter(q => {
  const { fresh, style } = parseRequest(q);
  return fresh || style !== -1;
}), []);
originalGenres.forEach((genre, style) => request(genre, { fresh: true, style }));
for (const [q, style] of [['«ПОП-хіт»', 6], ['ло-фай', 5], ['Кінострунні', 7],
  ['кінематографічний трек', 7], ['drum & bass', 9], ['R & B', 12], ['афробіт', 13],
  ['lo‑fi', 5], ["drum'n'bass", 9], ['average energy, Rage!', 3], ['попередній такт, стиль рок', 11]]) {
  request(q, { style });
}
for (const q of ['зроби хіп-хоп біт 92 BPM', 'make a hip-hop beat', 'Hip Hop', 'запиши реп', 'створи новий біт']) {
  request(q, { style: -1 });
  assert.equal(fallbackGenre(q), 'boom bap', q);
}
request('lo-fi hip hop beat', { style: 5 });
for (const q of ['спокійна музика для сну', 'репетиція', 'wrap it up', 'орбіта']) assert.equal(fallbackGenre(q), 'ambient', q);
for (const [q, key, mode] of [['C мажор', 0, 'major'], ['a moll', 9, 'minor'], ['у d мінор, швидше', 2, 'minor'],
  ['C♯ minor', 1, 'minor'], ['cb dur', 11, 'major'], ['B# major', 0, 'major'], ['Am', 9, 'minor']])
  assert.deepEqual(parseKey(q), { key, mode }, q);
for (const q of ['', 'H minor', 'minor', 'Cis minor', 'бас minor']) assert.deepEqual(parseKey(q), {}, q);

const note = (s, n = 60, extra = {}) => ({ s, n, d: 2, v: .5, ...extra });
const song = () => ({ key: 0, mode: 'major', sections: [{ id: 'v', start: 0, bars: 1 }, { id: 'h', start: 1, bars: 1 }],
  tracks: ['drum', 'synth', 'synth', 'synth', 'synth', 'drum', 'audio'].map((inst, i) => ({ name: 'T' + i, inst, notes: i === 6 ? [] : [note(0, 60 + i), note(20, 64)] })) });

// The nearest way to a new key, drums and locked tracks stay.
const moved = song();
moved.tracks[2].lock = true;
transpose(moved, 7, 'major');
assert.deepEqual([moved.key, moved.mode], [7, 'major']);
assert.deepEqual(moved.tracks.map(t => t.notes.map(n => n.n)), [[60, 64], [56, 59], [62, 64], [58, 59], [59, 59], [65, 64], []]);
const other = song();
transpose(other, 0, 'minor');
assert.deepEqual(other.tracks[1].notes.map(n => n.n), [60, 63], 'another mode uses its own scale');

const tools = { tr: s => s, isPiano: t => t.sample === 'grand' };
const edit = (x, q, range = [0, 32], seed = 5) => ruleEdits(x, q, range, rand(seed), tools);

// Only the notes inside the range change.
const dark = song();
assert.deepEqual(edit(dark, 'зроби темніше', [16, 32]), ['T2 на октаву нижче', 'T3 на октаву нижче', 'T4 на октаву нижче']);
assert.deepEqual(dark.tracks[2].notes, [note(0, 62), note(20, 52, { v: .5 * .91 })]);
assert.deepEqual(dark.tracks[1], song().tracks[1]);

// Removing by name, a locked track is left out, an unknown instrument is an error.
const removed = song();
removed.tracks[4].lock = true;
assert.deepEqual(edit(removed, 'remove chords, melody and pad'), ['Прибрати T2', 'Прибрати T3']);
assert.deepEqual(removed.tracks.map(t => t.notes.length), [2, 2, 0, 0, 2, 2, 0]);
const piano = song();
Object.assign(piano.tracks[2], { inst: 'sample', sample: 'grand' });
piano.tracks[3].sample = 'grand';
assert.deepEqual(edit(piano, 'прибери піаніно'), ['Прибрати T2'], 'only a sampler can play the piano');
assert.throws(() => edit(song(), 'remove xyz'), /Такого інструмента тут немає/);
assert.throws(() => edit(song(), 'прибери піаніно'), /Такого інструмента тут немає/);

// The same seed gives the same notes, new notes stay inside the range.
const [one, two, three] = [5, 5, 6].map(seed => { const x = song(); edit(x, 'перкусія, бас і нова melody: new melody', [0, 32], seed); return x; });
assert.deepEqual(one, two);
assert.notDeepEqual(one, three);
assert.ok(one.tracks[5].notes.length > 4 && one.tracks[5].notes.every(n => n.s >= 0 && n.s < 32));
assert.ok(one.tracks[1].notes.every((n, i) => n.d >= .25 && n.v >= .63 && (i % 3 === 0) === (n.glide !== 0)));
const turn = song();
assert.equal(edit(turn, 'transition').length, 1);
assert.equal(turn.tracks[3].notes.filter(n => n.v === .42).length, 18, 'nine notes before the end of each section');
assert.deepEqual(edit(song(), 'привіт'), []);


// New sections take the bars of the same kind; a drop takes the hook, an unknown one the verse.
const arranged = song();
arranged.tracks[2].lock = true;
const old = arranged.sections;
arranged.sections = [{ id: 'd', start: 0, bars: 2 }, { id: 'f', start: 2, bars: 1 }, { id: 'v', start: 3, bars: 2 }];
followSections(arranged, old);
assert.deepEqual(arranged.tracks[1].notes.map(n => [n.s, n.n]), [[4, 64], [20, 64], [32, 61], [48, 61], [64, 61]]);
assert.deepEqual(arranged.tracks[2].notes, song().tracks[2].notes);

console.log('PASS requests in two languages, keys, rule edits in a range, locked tracks, seeds, changes and new sections');
