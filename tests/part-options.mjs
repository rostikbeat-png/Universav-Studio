import assert from 'node:assert/strict';
import { applyPartOption, partBars, partContext, partFeels, partLoop, partRoles, partSchema, validatePartRequest, validateParts } from '../src/core/part-options.ts';
import { trackRegions } from '../src/core/clip-regions.ts';
import { originalFocus } from '../src/mix-plan.mjs';

const note = (s, n = 60, extra = {}) => ({ n, s, d: 4, v: 100 / 127, ...extra });
const lane = (inst, kind, notes = [], extra = {}) => ({
  kind, name: 'PRIVATE NAME', inst, notes, takes: [], vol: 1, pan: 0, wave: 'sine', second: 'sine', map: {}, auto: {}, rack: [], ...extra });
const song = () => ({ v: 2, name: 'PRIVATE SONG', bpm: 96, key: 9, mode: 'minor', swing: .2, lyrics: { 0: 'PRIVATE WORDS' }, memo: 'PRIVATE MEMO',
  sections: [{ id: 'v', start: 0, bars: 8, title: 'PRIVATE TITLE' }, { id: 'h', start: 8, bars: 12 }],
  tracks: [
    lane('drum', 0, [note(0, 36), note(4, 38), note(8, 36), note(9, 42, { muted: true })], { map: { 36: 'v1', 41: 'v2' } }),
    lane('synth', 1, [note(0, 33, { d: 24 }), note(32, 29)]),
    lane('sample', 2, [57, 60, 64].map(n => note(0, n, { d: 16 }))),
    lane('fm', 3), lane('synth', 3, [note(0, 72)], { lock: true }), lane('audio', 7, [note(0, 60, { src: 'v3' })]),
    lane('drum', 5),
  ] });
const request = (extra = {}) => ({ track: 4, role: 'lead', from: 1, to: 4, mode: 'add', ...extra });
const plan = (...options) => ({ options: options.map((notes, i) => ({ feel: partFeels[i], notes })) });
const good = plan([[0, 69, 4, 100], [8, 72, 4, 90]], [[0, 69, 2, 100], [6, 76, 2, 80]], [[4, 64, 60, 127]]);

// The contract with the interface and the providers.
assert.deepEqual(partRoles, originalFocus);
assert.deepEqual([1, 3, 4, 5, 16].map(to => partLoop(request({ to }))), [1, 3, 4, 4, 4]);
const strict = s => {
  if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(strict); }
  if (s.type === 'array') strict(s.items);
  for (const word of ['prefixItems', 'oneOf', 'const', 'uniqueItems']) assert.ok(!(word in s), word);
};
strict(partSchema);
assert.deepEqual([partSchema.properties.options.minItems, partSchema.properties.options.maxItems], [3, 3]);

// The request.
const refuse = (extra, message, x = song()) => assert.throws(() => validatePartRequest(x, request(extra)), message);
assert.deepEqual(validatePartRequest(song(), request()), request());
assert.doesNotThrow(() => validatePartRequest(song(), request({ from: 5, to: 20 })));
for (const bad of [{ from: 0 }, { to: 0 }, { from: 5 }, { to: 21 }, { from: 18, to: 21 }, { from: 1.5 }, { to: '4' }]) refuse(bad, /тактів/);
const long = { ...song(), sections: [{ id: 'v', start: 0, bars: 200 }] };
assert.doesNotThrow(() => validatePartRequest(long, request({ to: partBars })), 'one phrase for a whole song');
refuse({ to: partBars + 1 }, /128 тактів/, long);
for (const bad of [{ role: 'vocal' }, { role: 'toString' }, { mode: 'mix' }, { extra: 1 }]) refuse(bad, /Некоректний запит/);
for (const bad of [null, [], 'x', {}]) assert.throws(() => validatePartRequest(song(), bad), /Некоректний запит/);
for (const bad of [{ track: 0 }, { track: 8 }, { track: 1.5 }, { track: '4' }, { track: 5 }, { track: 6 }, { track: 1 },
  { role: 'drums' }, { role: 'percussion' }]) refuse(bad, /розблоковану MIDI/);
for (const role of ['drums', 'percussion']) assert.doesNotThrow(() => validatePartRequest(song(), request({ track: 7, role })));
refuse({ track: 2, role: 'bass' }, /уже є ноти/);
refuse({ track: 2, role: 'bass', from: 2, to: 2 }, /уже є ноти/); // a held note from bar 1 sounds here
refuse({ mode: 'replace' }, /немає нот/);
refuse({ track: 2, role: 'bass', from: 2, to: 2, mode: 'replace' }, /немає нот/); // but it does not begin here
assert.doesNotThrow(() => validatePartRequest(song(), request({ track: 2, role: 'bass', mode: 'replace' })));
refuse({ track: 'new', mode: 'replace' }, /наявну доріжку/);
const full = song(); while (full.tracks.length < 80) full.tracks.push(lane('synth', 3));
refuse({ track: 'new' }, /80/, full);

// The plan of a model. Nothing is repaired here. One or two good options are also a plan.
assert.equal(validateParts(good, song(), request()), good);
for (const n of [1, 2]) assert.doesNotThrow(() => validateParts({ options: good.options.slice(0, n) }, song(), request()));
const hostile = (value, extra, x) => assert.throws(() => validateParts(value, x ?? song(), request(extra)), /варіанти|Варіанти/);
const first = notes => ({ options: [{ feel: 'simple', notes }, ...good.options.slice(1)] });
for (const bad of [null, [], '3', {}, { options: null }, { options: [] }, { options: [...good.options, good.options[0]] },
  { ...good, note: 'x' }, { options: [null, ...good.options.slice(1)] }, { options: [{ ...good.options[0], url: 'x' }, ...good.options.slice(1)] },
  { options: [{ feel: 'funky', notes: [[0, 69, 4, 100]] }, ...good.options.slice(1)] }]) hostile(bad);
for (const notes of [[], {}, 'x', [null], [[0, 69, 4]], [[0, 69, 4, 100, 1]], [{ 0: 0, 1: 69, 2: 4, 3: 100, length: 4 }],
  [[0, 69, 4, '100']], [[.5, 69, 4, 100]], [[NaN, 69, 4, 100]], [[-1, 69, 4, 100]], [[64, 69, 1, 100]], [[62, 69, 3, 100]], [[0, 69, 0, 100]],
  [[0, 69, 4, 0]], [[0, 69, 4, 128]], [[0, 128, 4, 100]], [[0, 47, 4, 100]], [[0, 99, 4, 100]],
  [[0, 69, 4, 100], [0, 69, 4, 100]], [[0, 69, 4, 100], [0, 69, 8, 60]],
  Array.from({ length: 97 }, (_, i) => [i % 64, 60 + (i >> 6), 1, 100])]) hostile(first(notes));
assert.doesNotThrow(() => validateParts(first(Array.from({ length: 96 }, (_, i) => [i % 64, 60 + (i >> 6), 1, 100])), song(), request()));
hostile(good, { to: 1 }); // a note after the end of a shorter phrase
const louder = good.options[0].notes.map(([s, n, d]) => [s, n, d + 1, 60]).reverse();
assert.throws(() => validateParts({ options: [good.options[0], { feel: 'calm', notes: louder }, good.options[2]] }, song(), request()), /однакові/);
const drums = (n, track = 7, role = 'drums') => validateParts(plan([[0, n, 1, 90]], [[1, n, 1, 90]], [[2, n, 1, 90]]), song(), request({ track, role, from: 9, to: 9 }));
for (const n of [36, 38, 39, 42, 46]) assert.doesNotThrow(() => drums(n));
for (const n of [35, 41, 49, 60]) assert.throws(() => drums(n));
assert.doesNotThrow(() => drums(41, 1), 'a sound of this kit');
assert.throws(() => drums(36, 7, 'percussion'));
assert.throws(() => validateParts(good, song(), request({ track: 5 })), /розблоковану/, 'the project is checked again');

// What a model reads.
const x = song(), before = structuredClone(x), context = partContext(x, request({ from: 2, to: 7 }));
assert.deepEqual(x, before);
assert.ok(!/PRIVATE|v1|v2|v3/.test(JSON.stringify(context)));
assert.deepEqual([context.tempo, context.key, context.mode, context.scale, context.role, context.work, context.bars, context.steps, context.repeatedOver],
  [96, 'A', 'minor', 'A B C D E F G', 'lead', 'add', 4, 64, 6]);
assert.deepEqual(context.sections, [{ kind: 'verse', bars: 6 }]);
assert.deepEqual(partContext(x, request({ from: 7, to: 10 })).sections, [{ kind: 'verse', bars: 2 }, { kind: 'chorus', bars: 2 }]);
assert.deepEqual([context.target, context.lockedCount, context.omittedTracks], [4, 1, 0]);
assert.deepEqual(context.tracks, [
  { index: 1, kind: 0, role: 'drums', notes: [] },
  { index: 2, kind: 1, role: 'bass', notes: [[0, 33, 8, 100], [16, 29, 4, 100]] }, // the held note began before the phrase
  { index: 3, kind: 2, role: 'chords', notes: [] },
  { index: 7, kind: 5, role: 'percussion', notes: [] },
]);
assert.deepEqual(partContext(x, request()).tracks[0].notes, [[0, 36, 4, 100], [4, 38, 4, 100], [8, 36, 4, 100]], 'a muted note is not heard');
assert.deepEqual(partContext(x, request({ track: 1, role: 'drums', from: 9, to: 9 })).drumPitches, [36, 38, 39, 41, 42, 46]);
const old = partContext(x, request({ track: 2, role: 'bass', to: 1, mode: 'replace' }));
assert.deepEqual([old.replacedNotes, old.tracks.map(t => t.index)], [[[0, 33, 16, 100]], [1, 3, 4, 7]]);
const added = song();
added.tracks.push(lane('synth', 3, [note(0, 30)]), lane('synth', 3, [57, 60, 64].map(n => note(.1, n))), lane('synth', 3, [note(0, 74)], { mute: true }));
assert.deepEqual(partContext(added, request()).tracks.slice(-3).map(t => [t.role, t.muted]), [['bass', undefined], ['chords', undefined], ['lead', true]]);

// A dense song fits: strong beats, bass, drums and chords stay, and the context says what is missing.
const dense = song();
dense.tracks = Array.from({ length: 80 }, (_, i) => i % 7 === 5 ? lane('audio', 7) : lane(i % 7 === 0 || i % 7 === 6 ? 'drum' : 'synth', [0, 1, 2, 3, 4, 7, 5][i % 7],
  Array.from({ length: 256 }, (_, s) => note(s / 4, i % 7 ? 50 + s % 7 : [42, 36, 38][s % 3], { d: 60 }))));
const thin = partContext(dense, request({ track: 4, mode: 'replace' })), size = JSON.stringify({ prompt: 'я'.repeat(400), metadata: thin });
assert.ok(Buffer.byteLength(size) <= 8192 && JSON.stringify(thin).length <= 3350, String(JSON.stringify(thin).length));
assert.deepEqual(partContext(dense, request({ track: 4, mode: 'replace' })), thin);
assert.ok(thin.replacedNotes.length > 20 && thin.replacedCut > 0);
assert.ok(thin.omittedTracks > 0 && thin.tracks.length + thin.omittedTracks === dense.tracks.filter(t => t.inst !== 'audio').length - 1);
assert.deepEqual(thin.tracks.slice(0, 2).map(t => t.role), ['bass', 'bass'], 'the bass tracks come first');
const mixed = song();
for (const i of [0, 1, 2, 3, 6]) mixed.tracks[i].notes = Array.from({ length: 256 }, (_, s) => note(s / 4, i ? 50 + s % 7 : [42, 36, 38][s % 3]));
const heard = partContext(mixed, request({ mode: 'replace' })).tracks;
for (const t of heard.slice(0, 3)) {
  assert.ok(t.notes.length > 20 && t.cut > 0);
  assert.ok([0, 16, 32, 48].every(s => t.notes.some(n => n[0] === s)));
}
assert.ok(heard[0].notes.every(n => n[1] !== 42), 'kick and snare before hats');

// One option in the project. A phrase of four bars is repeated and cut after bar 6.
const target = song(), index = applyPartOption(target, request({ to: 6 }), good.options[2]);
assert.equal(index, 3);
assert.deepEqual(target.tracks[3].notes, [{ s: 4, n: 64, d: 60, v: 1 }, { s: 68, n: 64, d: 28, v: 1 }]);
assert.deepEqual(target.tracks.filter((_, i) => i !== 3), song().tracks.filter((_, i) => i !== 3));
assert.equal(target.swing, .2, 'odd steps stay whole numbers, the player adds the swing');
// The same pitch again ends the note before it.
applyPartOption(target, request({ from: 9, to: 9 }), { feel: 'calm', notes: [[0, 64, 16, 90], [8, 64, 8, 90], [0, 60, 16, 90]] });
assert.deepEqual(target.tracks[3].notes.slice(2).map(n => [n.s, n.n, n.d]), [[128, 60, 16], [128, 64, 8], [136, 64, 8]]);

// Replacing: a note belongs to the bar where it begins. The one from bar 1 keeps its length, bar 4 stays,
// audio on the track, takes and mute flags stay, and the note that rings after bar 3 goes with its beginning.
const bass = song(), clip = note(20, 60, { src: 'v3' }), take = note(18, 40);
bass.tracks[1].notes = [note(12, 33, { d: 12 }), note(16, 40), clip, note(46, 41, { d: 20 }), note(48, 28, { muted: true })];
bass.tracks[1].takes = [take];
applyPartOption(bass, request({ track: 2, role: 'bass', from: 2, to: 3, mode: 'replace' }), { feel: 'simple', notes: [[0, 45, 32, 127]] });
assert.deepEqual(bass.tracks[1].notes, [note(12, 33, { d: 12 }), { s: 16, n: 45, d: 32, v: 1 }, clip, note(48, 28, { muted: true })]);
assert.deepEqual(bass.tracks[1].takes, [take]);

// Clips: neighbours keep their borders, an empty saved clip is filled, new clips stop at sections and saved clips.
const clips = (x, i) => trackRegions(x.tracks[i], x.sections).map(r => [r.start, r.bars]);
const near = song();
near.tracks[3].notes = [note(0), note(16)];
applyPartOption(near, request({ from: 3, to: 10 }), { feel: 'simple', notes: [[0, 60, 4, 90]] });
assert.deepEqual(clips(near, 3), [[0, 2], [2, 6], [8, 2]]);
const again = structuredClone(near);
applyPartOption(again, request({ from: 3, to: 6, mode: 'replace' }), { feel: 'busy', notes: [[60, 60, 4, 90]] });
assert.deepEqual(clips(again, 3), clips(near, 3), 'fewer notes do not split a clip');
const drawn = song();
drawn.tracks[3].regions = [{ start: 1, bars: 2 }, null, { start: 12, bars: 1 }];
applyPartOption(drawn, request({ from: 1, to: 4 }), good.options[0]);
assert.deepEqual(clips(drawn, 3), [[0, 1], [1, 2], [3, 1], [12, 1]]);
assert.deepEqual(drawn.tracks[3].regions.slice(0, 3), [{ start: 1, bars: 2 }, null, { start: 12, bars: 1 }]);

// A new track is made by the editor.
const fresh = song(), empty = lane('synth', 1);
assert.equal(applyPartOption(fresh, request({ track: 'new', role: 'bass' }), { feel: 'simple', notes: [[0, 33, 4, 90]] }, empty), 7);
assert.deepEqual([fresh.tracks[7] === empty, empty.notes.length, empty.regions], [true, 1, [{ start: 0, bars: 4 }]]);

// Nothing changes when an option cannot be used.
const crowded = song();
crowded.tracks[0].takes = Array(249999).fill(note(0));
for (const [x, r, option, made] of [
  [song(), {}, { feel: 'simple', notes: [[0, 20, 4, 90]] }],
  [song(), { track: 'new' }, good.options[0]],
  [song(), { track: 'new' }, good.options[0], lane('drum', 0)],
  [song(), { track: 'new' }, good.options[0], lane('synth', 3, [note(0)])],
  [song(), { track: 5 }, good.options[0]],
  [crowded, {}, good.options[0]],
]) {
  const count = x.tracks.map(t => [t.notes.length, t.regions]);
  assert.throws(() => applyPartOption(x, request(r), option, made));
  assert.deepEqual(x.tracks.map(t => [t.notes.length, t.regions]), count);
}

// A break without this part stays a break, and the sections around it get the new notes.
const broken = song(), beats = broken.tracks[0];
broken.sections = [{ id: 'v', start: 0, bars: 4 }, { id: 'b', start: 4, bars: 4 }, { id: 'h', start: 8, bars: 4 }];
beats.notes = [note(0, 36), note(130, 36)];
applyPartOption(broken, request({ track: 1, role: 'drums', from: 1, to: 12, mode: 'replace' }), { feel: 'simple', notes: [[0, 36, 1, 100]] });
assert.deepEqual(beats.notes.map(n => n.s), [0, 128]);

console.log('PASS part options: request rules, hostile plans, private context with a size limit, repeated phrase, replaced notes and clips');
