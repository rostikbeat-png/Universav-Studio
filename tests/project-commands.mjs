import assert from 'node:assert/strict';
import { createProjectCommands } from '../src/core/project-commands.ts';

// Text commands and note, clip, tempo and key edits without the editor. Preview, undo and the
// mixer commands are checked through the public actions in producer-actions.mjs.
const uk = createProjectCommands(text => text), en = createProjectCommands((_, text) => text);
const { parse, settings, clip, editNotes, batchNotes, arrangeBlank } = en;

// The same command in both languages.
for (const [a, b, wanted] of [
  ['set tempo to 128 bpm', 'встанови темп на 128', { op: 'tempo', value: 128 }],
  ['key F# minor', 'тональність F# мінор', { op: 'key', key: 'F#', mode: 'minor' }],
  ['swing 12.5%', 'свінг 12.5', { op: 'swing', value: 12.5 }],
  ['add track sample Keys', 'додай доріжку семплер Keys', { op: 'track', inst: 'sample', name: 'Keys' }],
  ['clip 4 copy 1 to 5', 'кліп 4 копіюй 1 у 5', { op: 'clip', action: 'copy', track: 4, bar: 1, to: 5 }],
  ['track 2 transpose by -3 bars 1-4', '2 транспонуй на -3 такти 1–4', { op: 'transpose', track: 2, from: 1, to: 4, semitones: -3 }],
  ['4 quantize 2 bar 3', '4 квантизуй 2 такти 3', { op: 'quantize', track: 4, from: 3, to: 3, grid: 2 }],
  ['master volume 75', 'майстер гучність 75', { op: 'mix', track: 'master', field: 'gain', value: 75 }],
  ['3 unsolo', '3 unsolo', { op: 'mix', track: 3, field: 'solo', value: false }],
  ['5 variation octave', '5 варіація октава', { op: 'variation', track: 5, kind: 'octave' }],
  ['1 fx limiter 90 off', '1 ефект лімітер 90 вимк', { op: 'fx', track: 1, effect: 'limit', value: 90, on: false }],
  ['2 automation 5 80', '2 автоматизація 5 80', { op: 'automation', track: 2, bar: 5, value: 80 }],
]) for (const line of [a, b]) assert.deepEqual(parse(line), [wanted], line);
assert.deepEqual(parse('tempo 90; swing 5\nkey C major').map(c => c.op), ['tempo', 'swing', 'key']);

// Unknown words, fields and operations are refused, each language has its own message.
for (const bad of ['', 'hello', '4 gain 50 bars 1-2', '4 mute bar 1', 'tempo 90;'.repeat(17), 'x'.repeat(1601), [], null, 7,
  { op: 'tempo', value: 90, extra: 1 }, { op: 'toString' }, { op: '__proto__' }, [{ op: 'tempo', value: 90 }, 'tempo 90']])
  assert.throws(() => parse(bad), Error, JSON.stringify(bad));
assert.throws(() => uk.parse('hello'), /Невідома команда/);
assert.throws(() => parse('hello'), /Unknown command/);
assert.throws(() => parse({ op: 'notes', track: 1 }), /Unknown command/, 'only a file may send notes');
assert.equal(parse({ op: 'notes', track: 1 }, true)[0].op, 'notes');
const input = { op: 'tempo', value: 90 };
assert.notEqual(parse(input)[0], input, 'the caller cannot change a parsed command');

const note = (s, n = 60, d = 1, extra = {}) => ({ s, n, d, v: .5, ...extra });
const song = (notes = [], more = {}) => ({ bpm: 120, key: 0, mode: 'major', swing: 0, lyrics: {},
  sections: [{ id: 'v', start: 0, bars: 4 }, { id: 'h', start: 4, bars: 4 }],
  tracks: [{ name: 'Lead', inst: 'synth', notes, takes: [], auto: {}, ...more }] });
const lane = x => x.tracks[0];

// Free audio keeps its length in seconds, audio bound to the tempo keeps its length in steps.
const audio = song([note(0, 60, 16), note(32, 60, 16, { sync: true })], { inst: 'audio' });
settings(audio, { op: 'tempo', value: 60 });
assert.deepEqual([audio.bpm, ...lane(audio).notes.map(n => n.d)], [60, 8, 16]);
const melody = song([note(0, 60), note(4, 64)]);
settings(melody, { op: 'key', key: 'Bb', mode: 'minor' });
assert.deepEqual([melody.key, melody.mode, ...lane(melody).notes.map(n => n.n)], [10, 'minor', 58, 61]);
for (const value of [39, 241, '90', NaN, undefined]) assert.throws(() => settings(song(), { op: 'tempo', value }), /40–240/);
assert.throws(() => settings(song([note(0)], { lock: true }), { op: 'key', key: 'D', mode: 'major' }), /locked notes/);

// Clips: a cut keeps the sound, a copy and a move need a free place inside one section.
const cut = song([note(0, 60, 32, { src: 'a', from: 1, to: 5 })], { inst: 'audio' });
clip(cut, { op: 'clip', action: 'split', track: 1, bar: 1, to: 2 });
assert.deepEqual(lane(cut).notes.map(n => [n.s, n.d, n.from, n.to]), [[0, 16, 1, 3], [16, 16, 3, 5]]);
const back = song([note(0, 60, 32, { src: 'a', from: 1, to: 5, rev: true })], { inst: 'audio' });
clip(back, { op: 'clip', action: 'split', track: 1, bar: 2, to: 2 });
assert.deepEqual(lane(back).notes.map(n => [n.s, n.from, n.to]), [[0, 3, 5], [16, 1, 3]]);
const midi = song([note(0), note(17, 62)], { regions: [{ start: 0, bars: 2 }] });
clip(midi, { op: 'clip', action: 'copy', track: 1, bar: 1, to: 5 });
assert.deepEqual([lane(midi).notes.map(n => n.s), lane(midi).regions], [[0, 17, 64, 81], [{ start: 0, bars: 2 }, { start: 4, bars: 2 }]]);
clip(midi, { op: 'clip', action: 'move', track: 1, bar: 5, to: 7 });
assert.deepEqual(lane(midi).notes.map(n => n.s), [0, 17, 96, 113]);
clip(midi, { op: 'clip', action: 'split', track: 1, bar: 1, to: 2 });
assert.deepEqual(lane(midi).regions, [{ start: 6, bars: 2 }, { start: 0, bars: 1 }, { start: 1, bars: 1 }]);
for (const [to, message] of [[7, /occupies/], [8, /different free location|occupies/], [9, /valid bars/]])
  assert.throws(() => clip(midi, { op: 'clip', action: 'copy', track: 1, bar: 1, to }), message);
assert.throws(() => clip(song([note(0), note(16)]), { op: 'clip', action: 'move', track: 1, bar: 1, to: 4 }), /one section/);

// Note edits stay in the bars, keep the lengths and never make two equal notes overlap.
const grid = song([note(.4), note(3.6, 62), note(40, 64)]);
editNotes(grid, { op: 'quantize', track: 1, grid: 2, from: 1, to: 1 });
assert.deepEqual(lane(grid).notes.map(n => n.s), [0, 4, 40]);
assert.throws(() => editNotes(song([note(.1), note(1.2)]), { op: 'quantize', track: 1, grid: 4 }), /same-pitch overlap/);
assert.throws(() => editNotes(song([note(0, 120)]), { op: 'transpose', track: 1, semitones: 12 }), /0–127/);
const human = song([note(1), note(2, 62), note(3, 64)]);
editNotes(human, { op: 'variation', track: 1, kind: 'humanize' });
assert.ok(lane(human).notes.every((n, i) => n.s !== i + 1 && Math.abs(n.s - i - 1) <= .081 && Math.abs(n.v / .5 - 1) <= .041));

const batch = song([note(0), note(20)]);
batchNotes(batch, { op: 'notes', track: 1, from: 2, to: 2, mode: 'replace', notes: [note(24, 65), note(16, 64)] });
assert.deepEqual(lane(batch).notes.map(n => [n.s, n.n]), [[0, 60], [16, 64], [24, 65]]);
for (const wrong of [note(0), note(16, 128), note(16, 60, 99), { ...note(16), src: 'a' }, null])
  assert.throws(() => batchNotes(batch, { op: 'notes', track: 1, from: 2, to: 2, mode: 'append', notes: [wrong] }), /Invalid note/);

const empty = song();
arrangeBlank(empty, { op: 'arrangement', sections: [{ id: 'i', bars: 2 }, { id: 'd', bars: 6 }] });
assert.deepEqual(empty.sections, [{ id: 'i', start: 0, bars: 2 }, { id: 'd', start: 2, bars: 6 }]);
assert.throws(() => arrangeBlank(song([note(0)]), { op: 'arrangement', sections: [{ id: 'i', bars: 2 }] }), /empty project/);
assert.throws(() => arrangeBlank(empty, { op: 'arrangement', sections: [{ id: 'x', bars: 2 }] }), /id i\/v\/h/);

console.log('PASS commands in two languages, refused input, tempo, key, clips, note edits and an empty arrangement');
