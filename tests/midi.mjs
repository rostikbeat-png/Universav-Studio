import assert from 'node:assert/strict';
import { midi, parseMidi } from '../src/core/midi.ts';

const note = { n: 60, s: 2, d: 1.5, v: 80 / 127 };
const project = { bpm: 120, tracks: [
  { inst: 'synth', name: 'Синт', notes: [note, { ...note, muted: true }] },
  { inst: 'audio', name: 'Audio', notes: [note] },
  { inst: 'drum', name: 'Kit', notes: [note] },
] };
const bytes = midi(project);
const parse = data => parseMidi(data, message => 'translated ' + message);
assert.deepEqual([...bytes.slice(0, 14)], [77,84,104,100,0,0,0,6,0,1,0,3,1,224]);
const kit = { dr: true, name: 'Kit', notes: [note] };
assert.deepEqual(parse(bytes), {
  bpm: 120, length: 3.5,
  out: [{ dr: false, name: 'Синт', notes: [note] }, kit],
});
assert.deepEqual(parse(midi(project, 2)).out, [kit]);
assert.throws(() => parse(midi(project, 1)), /translated MIDI/);
assert.throws(() => parse(new Uint8Array(14)), /translated/);
console.log('PASS MIDI timing, UTF-8 titles, muted notes, audio exclusion, stems and errors');
