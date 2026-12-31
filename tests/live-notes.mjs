import assert from 'node:assert/strict';
import { beatsLeft, createHeldNotes, keyPitch, mergeTake, midiEvent, startOctave, takeNote, takeRegions,
  tapTempo, tapsWith, toGrid } from '../src/core/live-notes.ts';

// Keys
assert.equal(keyPitch('KeyA', 4), 60);
assert.equal(keyPitch('KeyK', 4), 72);
assert.equal(keyPitch('KeyW', 4), 61);
assert.equal(keyPitch('BracketRight', 4), 78);
assert.equal(keyPitch('KeyM', 4), null, 'M stays the metronome');
assert.equal(keyPitch('KeyC', 4), null, 'C stays the clip cutter');
assert.equal(keyPitch('constructor', 4), null);
assert.equal(keyPitch('BracketRight', 9), null, 'above MIDI 127');
assert.equal(startOctave({ kind: 1, inst: 'synth' }), 2);
assert.equal(keyPitch('KeyA', startOctave({ kind: 0, inst: 'drum' })), 36, 'the first key is the kick');
assert.equal(startOctave({ kind: 3, inst: 'fm' }), 4);

// MIDI bytes
assert.deepEqual(midiEvent([0x93, 60, 127]), { type: 'on', n: 60, v: 1 });
assert.deepEqual(midiEvent([0x90, 60, 0]), { type: 'off', n: 60 }, 'velocity 0 is a release');
assert.deepEqual(midiEvent([0x81, 60, 40]), { type: 'off', n: 60 });
assert.deepEqual(midiEvent([0xb0, 64, 64]), { type: 'pedal', down: true });
assert.deepEqual(midiEvent([0xb0, 64, 63]), { type: 'pedal', down: false });
assert.deepEqual(midiEvent([0xb0, 123, 0]), { type: 'silence' });
for (const other of [[0xf8], [0xe0, 0, 64], [0xb0, 1, 5], [], null]) assert.equal(midiEvent(other), null);

// Held notes: every start has one end
{
  const log = [], held = createHeldNotes({ start: n => { log.push('+' + n); return n; }, end: n => log.push('-' + n) }, 3);
  const flush = () => log.splice(0).join(' ');
  held.on('keys', 60, 1, 0); held.on('midi', 60, 1, 0);
  held.off('keys', 60, 1);
  assert.equal(flush(), '+60 +60 -60', 'two devices hold the same note separately');
  held.off('keys', 60, 1);
  assert.equal(flush(), '', 'a second release does nothing');
  held.pedal('midi', true, 1); held.off('midi', 60, 1);
  assert.equal(held.size, 1, 'the pedal holds it');
  held.on('midi', 60, 1, 2);
  assert.equal(flush(), '-60 +60', 'a repeated note under the pedal starts again');
  held.pedal('midi', false, 3);
  assert.equal(flush(), '', 'the key is down, so the pedal does not end it');
  held.off('midi', 60, 3);
  assert.equal(flush(), '-60');
  held.pedal('midi', true, 4); held.on('midi', 1, 1, 4); held.off('midi', 1, 4); held.pedal('midi', false, 5);
  assert.equal(flush(), '+1 -1');
  held.on('a', 1, 1, 0); held.on('a', 2, 1, 0); held.on('b', 3, 1, 0); held.on('b', 4, 1, 0);
  assert.equal(flush(), '+1 +2 +3 -1 +4', 'the oldest note gives way');
  held.clear(1, 'b');
  assert.equal(flush(), '-3 -4');
  held.pedal('a', true, 1); held.clear(1);
  assert.equal(flush(), '-2');
  held.on('a', 5, 1, 2); held.off('a', 5, 3);
  assert.equal(flush(), '+5 -5', 'clear forgets the pedal');
  assert.equal(held.size, 0);
}

// Position of played notes. 120 BPM: a step is 0.125 s.
const time = { base: 10, step: .125, from: 16, end: 64, cycle: null, grid: 0, swing: 0 };
const play = (start, end, patch = {}) => takeNote({ n: 60, v: .8, start, end }, { ...time, ...patch });
assert.deepEqual(play(10.5, 10.75), { n: 60, v: .8, s: 20, d: 2, lap: 0 });
assert.equal(play(9.9, 10.25).s, 16, 'a little early belongs to the first beat');
assert.equal(play(9.9, 10.25).d, 2);
assert.equal(play(9.5, 10.25), null, 'played during the count-in');
assert.equal(play(9.85, 9.95), null, 'ended before the take');
assert.equal(play(16, 16.5), null, 'after the end');
assert.equal(play(15.9, 20).d, .8, 'cut at the end');
assert.equal(play(10.5, 10.5).d, .125);
// Grid
assert.equal(play(10.53, 10.7, { grid: 1 }).s, 20);
assert.equal(play(10.59, 10.7, { grid: 1 }).s, 21);
assert.equal(play(15.99, 16.2, { grid: 1 }).s, 63, 'the last step, not the end');
assert.equal(toGrid(5.2, 1, .23), 5, 'the swung step is heard at 5.23');
assert.equal(toGrid(4.6, 1, .23), 4, 'closer to 4 than to the swung 5');
assert.equal(toGrid(4.6, 1, 0), 5);
assert.equal(toGrid(.1, 4, 0), 0);
assert.ok(!Number.isInteger(play(10 + 5 * .125, 11, { swing: .2 }).s), 'free timing is not moved by the swing');
// Loop from 16 to 32: one lap takes 2 s
const loop = { cycle: 16, end: 32 };
assert.deepEqual([play(12.5, 12.75, loop).s, play(12.5, 12.75, loop).lap], [20, 1]);
assert.deepEqual([play(16.5, 16.75, loop).s, play(16.5, 16.75, loop).lap], [20, 3]);
assert.deepEqual([play(11.98, 12.25, loop).s, play(11.98, 12.25, loop).lap], [16, 1], 'just before the loop starts again');
assert.deepEqual([play(13.98, 14.25, loop).s, play(13.98, 14.25, loop).lap], [16, 2]);
assert.deepEqual([play(11.95, 12.25, { ...loop, grid: 1 }).s, play(11.95, 12.25, { ...loop, grid: 1 }).lap], [16, 1]);
assert.equal(play(11.5, 14, loop).d, 4, 'a note does not cross the loop');

// Overdub
const old = [{ n: 60, s: 16, d: 1, v: .5, glide: 2 }, { n: 62, s: 16, d: 1, v: .5 }];
const take = [{ n: 60, s: 16, d: 2, v: .9, lap: 0 }, { n: 64, s: 20, d: 1, v: .4, lap: 0 }, { n: 64, s: 20, d: 3, v: .6, lap: 1 }];
assert.deepEqual(mergeTake(old, take), [old[1], { n: 60, s: 16, d: 2, v: .9 }, { n: 64, s: 20, d: 3, v: .6 }]);

// Clips
const sections = [{ start: 0, bars: 4 }, { start: 4, bars: 4 }], at = (...bars) => bars.map(b => ({ n: 60, s: b * 16, d: 1, v: 1 }));
assert.deepEqual(takeRegions([], sections, at(1, 3)), [{ start: 1, bars: 3 }], 'silence inside does not cut the clip');
assert.deepEqual(takeRegions([], sections, at(2, 5)), [{ start: 2, bars: 2 }, { start: 4, bars: 2 }]);
assert.deepEqual(takeRegions([{ start: 2, bars: 1 }], sections, at(1, 2, 3)), [{ start: 1, bars: 1 }, { start: 2, bars: 1 }, { start: 3, bars: 1 }]);
assert.deepEqual(takeRegions([{ start: 0, bars: 4 }], sections, at(1)), [{ start: 0, bars: 4 }]);

// Countdown and tapping
assert.deepEqual([0, 7.9, 8, 9.4, 9.6, 10, 11].map(now => beatsLeft(10, .125, 4, now)), [4, 4, 4, 2, 1, 0, 0]);
let taps = [];
for (const t of [0, 500, 1010, 1500, 2000]) taps = tapsWith(taps, t);
assert.equal(tapTempo(taps), 120);
assert.equal(tapTempo(taps.slice(0, 2)), null);
assert.deepEqual(tapsWith(taps, 9000), [9000], 'a pause begins again');
assert.equal(tapTempo([0, 100, 200, 300]), null, '600 BPM is no tempo');
console.log('PASS piano keys, MIDI bytes, held notes, played positions, loop laps, clips, countdown, tap tempo');
