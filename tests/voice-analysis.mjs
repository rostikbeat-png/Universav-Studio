import assert from 'node:assert/strict';
import { analyzeRef, estimateTempo } from '../src/core/reference-analysis.ts';
import { tuneVoice, voicePitch } from '../src/core/vocal-pitch.ts';

const rate = 22050, frequency = n => 440 * 2 ** ((n - 69) / 12);
const buffer = (seconds, fn) => {
  const a = Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => fn(i / rate));
  return { sampleRate: rate, getChannelData: () => a };
};

// A click on every beat over I, IV, V, I in C major, one chord per bar, the second half louder.
const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]];
const song = bpm => buffer(32 * 60 / bpm, t => {
  const beat = t * bpm / 60, bar = Math.floor(beat / 4), level = beat < 16 ? .3 : 1;
  const click = Math.exp(-(beat % 1) * 60) * Math.sin(2 * Math.PI * 1800 * t) * .8;
  return level * (click + chords[bar % 4].reduce((sum, n) => sum + .08 * Math.sin(2 * Math.PI * frequency(n) * t), 0));
});
for (const bpm of [90, 120, 140]) {
  const found = estimateTempo(song(bpm).getChannelData(0), rate);
  assert.ok(Math.abs(found - bpm) <= 1, bpm + ' ' + found);
}
const result = analyzeRef(song(120), () => Error('short'));
assert.deepEqual([result.bpm, result.key, result.mode], [120, 0, 'major']);
assert.deepEqual(result.chords.slice(0, 4), ['C', 'F', 'G', 'C']);
assert.deepEqual(result.sections.map(s => s.level), ['тихо', 'пік']);
assert.throws(() => analyzeRef(buffer(1, () => 0), () => Error('short')), /short/);

// A held A4 that is a third of a semitone flat, a pause, then C5.
const voice = buffer(1.5, t => t < .6 ? .3 * Math.sin(2 * Math.PI * frequency(68.7) * t) : t < .8 ? 0 : .3 * Math.sin(2 * Math.PI * frequency(72) * t));
const project = { key: 0, mode: 'major', bpm: 120 }, { frames, notes } = voicePitch(voice, project, 16);
assert.deepEqual(notes.map(n => n.n), [69, 72]);
assert.ok(notes[0].s === 16 && Math.abs(notes[0].d * .125 - .6) < .05 && Math.abs(notes[1].s - 16 - 6.4) < .4, JSON.stringify(notes));
assert.ok(frames.filter(f => f.target === 69).every(f => Math.abs(f.midi - 68.7) < .1));
const source = voice.getChannelData(0), tuned = tuneVoice(source, rate, frames);
// Measured again, the median of the held note is on the target, a tenth of a semitone at most away.
const again = voicePitch({ sampleRate: rate, getChannelData: () => tuned }, project).frames.slice(2, 12).map(f => f.midi).sort((a, b) => a - b);
assert.ok(Math.abs(again[5] - 69) < .1, 'tuned to ' + again[5]);
assert.equal(tuned.length, source.length);
assert.deepEqual(tuned.slice(rate * .7, rate * .75), source.slice(rate * .7, rate * .75), 'silence stays as it is');

console.log('PASS tempo, key, chords and levels of a reference, pitch and tuning of a voice');
