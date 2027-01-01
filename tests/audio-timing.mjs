import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { blockStart, codecDelay, compressorFrames, heardAt, mixDelays, removeDelay, sameStart, songTail, steadyMoment, takeLead } from '../src/core/audio-timing.ts';

after(() => console.log('PASS mix delays, removal of the delay, Opus warm-up, first block and lead of a take, when a sound is heard, steady start of playback'));

const comp = (v = .5, on = true) => ({ id: 'comp', v, on });
const song = (racks, master = []) => ({ tracks: racks.map(rack => ({ rack })), master: { rack: master } });

test('compressor look-ahead in frames', () => {
  assert.deepEqual([44100, 48000, 96000].map(compressorFrames), [264, 288, 576]);
});

test('tracks wait for the slowest one, the master adds its own delay', () => {
  assert.deepEqual(mixDelays(song([[], [comp()], [comp(), comp()]]), -1, 48000, false), { tracks: [576, 288, 0], aligned: 576, total: 576 });
  assert.deepEqual(mixDelays(song([[], []], [comp()]), -1, 48000, true), { tracks: [0, 0], aligned: 0, total: 576 });
});

test('no compressor, a disabled one or a zero one means no delay at all', () => {
  const x = song([[comp(.5, false)], [comp(0)], [{ id: 'limit', v: .92, on: true }, { id: 'verb', v: .3, on: true }]]);
  assert.deepEqual(mixDelays(x, -1, 48000, false), { tracks: [0, 0, 0], aligned: 0, total: 0 });
});

test('a stem ignores the tracks that are not rendered', () => {
  const x = song([[], [comp()]]);
  assert.equal(mixDelays(x, 0, 48000, false).total, 0);
  assert.equal(mixDelays(x, 1, 48000, false).total, 288);
});

test('removing the delay keeps the length and silences the end', () => {
  const a = Float32Array.from([0, 0, 1, 2, 3]), b = { numberOfChannels: 1, getChannelData: () => a };
  removeDelay(b, 0); assert.deepEqual([...a], [0, 0, 1, 2, 3]);
  removeDelay(b, 2); assert.deepEqual([...a], [1, 2, 3, 0, 0]);
});

test('the tail of a song lasts as long as its echo', () => {
  const note = (s, d = 1, more = {}) => ({ s, d, ...more }), echo = { id: 'delay', v: 1, on: true };
  const make = (tracks, bpm = 60, master = []) => ({ bpm, sections: [{ start: 0, bars: 4 }], master: { rack: master },
    tracks: tracks.map(([rack, ...notes]) => ({ inst: 'synth', release: .1, rack, notes })) });
  assert.equal(songTail(make([[[], note(63, 40)]])), 2);
  assert.equal(songTail(make([[[{ ...echo, on: false }], note(63)], [[{ ...echo, v: 0 }], note(63)]])), 2);
  assert.equal(songTail(make([[[echo]], [[echo], note(63, 1, { muted: true })]])), 2);
  // Seven repeats of 0.75 s are above -72 dB. An echo that ends inside the song adds nothing.
  assert.ok(Math.abs(songTail(make([[[echo], note(63)]])) - 5.6) < .01);
  assert.equal(songTail(make([[[echo], note(20)]])), 2);
  // The effects of the master follow those of the track, and a faster song has a shorter echo.
  assert.ok(songTail(make([[[echo], note(63)]], 60, [{ id: 'verb', v: .3, on: true }])) > 7);
  assert.ok(songTail(make([[[echo], note(63)]], 120)) < 3);
  // A curve can open an echo that is closed at first.
  assert.ok(songTail(make([[[{ ...echo, v: 0, curve: [{ s: 0, v: 0 }, { s: 60, v: 1 }] }], note(63)]])) > 5);
});

test('Opus warm-up: hidden, declared, already removed, other formats', () => {
  const head = skip => Uint8Array.from([26, 69, ...Buffer.from('OpusHead'), 1, 1, skip & 255, skip >> 8, 0, 0, 0, 0]);
  assert.equal(codecDelay(head(0), .48), .0065);
  assert.equal(codecDelay(head(3840), .48), .08);
  assert.equal(codecDelay(head(312), .48 - .0065), 0);
  // 44.1 kHz contexts round the length to a whole sample.
  assert.equal(codecDelay(head(0), Math.round(.4825 * 44100) / 44100), .0065);
  assert.equal(codecDelay(new Uint8Array(64), .48), 0);
});

test('probes narrow down the first block of the take', () => {
  const starts = [10, 10.0025, 10.005, 10.0075], near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ' + b);
  near(blockStart(starts, [false, false, false]), 10.00625);
  near(blockStart(starts, [false, false, true]), 10.00375);
  near(blockStart(starts, [true, true, true]), 9.99875);
  // An earlier match behind a mismatch cannot be right.
  near(blockStart(starts, [true, false, false]), 10.00625);
});

test('recordings are compared from the first sample, without the cut end', () => {
  const a = Float32Array.from({ length: 20000 }, (_, i) => Math.sin(i / 7)), cut = a.slice(0, 15000);
  cut.fill(0, 12000);
  assert.equal(sameStart(a, cut), true);
  assert.equal(sameStart(a, a.slice(480)), false);
  assert.equal(sameStart(a, a.slice(0, 7000)), false, 'too short to tell');
});

test('a sound is heard after the delay of the device, also when the browser does not know the moment', () => {
  const now = performance.now() / 1000, near = (c, wanted) => assert.ok(Math.abs(heardAt(c, 5.5) - wanted) < .01, heardAt(c, 5.5) - now + ' instead of ' + (wanted - now));
  const clock = { currentTime: 5, baseLatency: .02, outputLatency: .05 }, pair = (ago, contextTime) => ({ ...clock, getOutputTimestamp: () => ({ performanceTime: (now - ago) * 1000, contextTime }) });
  // The moment 4.7 of the audio clock has left 0.1 s ago: 0.2 s lie between the clock and the ear.
  near(pair(.1, 4.7), now + .7);
  // No such pair, an empty one, and an old one from before the sound stood still for a minute.
  for (const c of [clock, { ...clock, getOutputTimestamp: () => ({ performanceTime: 0, contextTime: 0 }) }, pair(60.1, 4.7)]) near(c, now + .56);
  near({ currentTime: 5 }, now + .5);
});

test('the start of playback is steady although the audio clock goes in blocks', () => {
  // A look every 28 ms at a clock that goes in blocks of `block` ms. The sound began at 1000.
  const look = (now, block, late = 0) => now - Math.floor((now - 1000 - late) / block) * block;
  for (const block of [2.67, 10.67, 42.67]) {
    const begin = steadyMoment(), seen = Array.from({ length: 200 }, (_, k) => begin(look(1040 + k * 28.3, block))).slice(40);
    assert.ok(Math.max(...seen) - Math.min(...seen) < block * .3, block + ': ' + Math.min(...seen) + ' to ' + Math.max(...seen));
    assert.ok(seen.every(v => v > 1000 && v < 1000 + block), 'inside the block');
  }
  // The sound stood still for 300 ms: the new start counts at once, not after a long approach.
  const begin = steadyMoment();
  for (let k = 0; k < 40; k++) begin(look(1040 + k * 28.3, 10.67));
  assert.ok(Math.abs(begin(look(2800, 10.67, 300)) - 1305) < 6);
});

test('the lead of a take adds all delays and survives missing browser values', () => {
  const t = { file: 10, beat: 10.15, input: .02, codec: .0065 };
  assert.ok(Math.abs(takeLead(t) - .1765) < 1e-9);
  assert.ok(Math.abs(takeLead({ ...t, input: undefined }) - .1565) < 1e-9);
  assert.ok(takeLead({ ...t, input: 50 }) < 1.2, 'a nonsense device value is limited');
});
