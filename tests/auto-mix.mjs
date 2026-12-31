import assert from 'node:assert/strict';
import { busiestRange, faderDb, guessRole, headroomGain, mixFaders, mixRack, mixRoles, mixSpaces, ownRack, partPans,
  partPressure, partTone, roleLoudness, roleSpace } from '../src/core/auto-mix.ts';
import { EMPTY_BAND, audibleGains, genreCurve, matchGains, mixGenres, styleGenre, toneBands } from '../src/core/tone-match.ts';

// ---- Tone
const rate = 48000;
const buffer = (make, seconds = 4) => {
  const data = Float32Array.from({ length: rate * seconds }, (_, i) => make(i / rate));
  return { length: data.length, sampleRate: rate, numberOfChannels: 1, getChannelData: () => data };
};
const sine = hz => t => .3 * Math.sin(2 * Math.PI * hz * t);
for (const [i, hz] of [60, 120, 250, 500, 1000, 2000, 4000, 8000].entries()) {
  const bands = toneBands(buffer(sine(hz)));
  assert.equal(bands.indexOf(Math.max(...bands)), i, hz + ' Hz is in its own band');
  assert.ok(Math.abs(bands[i]) < .1);
}
const pair = toneBands(buffer(t => sine(120)(t) + .1 * sine(4000)(t)));
assert.ok(Math.abs(pair[1] - pair[6] - 20) < .3, 'ten times quieter is 20 dB');
assert.equal(toneBands(buffer(() => 0)), null);
assert.equal(toneBands(buffer(sine(500), .05)).length, 8, 'shorter than one window');
assert.equal(mixGenres.length, 6);
assert.ok([...Array(15).keys()].every(style => mixGenres.includes(styleGenre(style))));

const curve = genreCurve('pop');
assert.ok(!audibleGains(matchGains(curve, curve, 1)), 'nothing to correct');
assert.ok(!audibleGains(matchGains(curve.map(v => v - 7), curve, 1)), 'level is not tone');
const dull = matchGains(curve.map((v, i) => i > 5 ? v - 8 : v), curve, .6);
assert.ok(dull[7] > 2 && dull[7] <= 5 && dull[1] < 0, dull.join());
assert.ok(matchGains(curve.map((v, i) => i > 5 ? v - 30 : v), curve, 1).every(g => Math.abs(g) <= 5), 'at most 5 dB');
assert.deepEqual(matchGains(curve.map((v, i) => i === 3 ? 0 : EMPTY_BAND), curve, 1), Array(8).fill(0), 'one tone has no balance');
assert.equal(matchGains(curve.map((v, i) => i === 7 ? EMPTY_BAND : v + i), curve, 1)[7], 0, 'an empty band is not lifted');
const [half, full] = [.5, 1].map(amount => matchGains(curve.map((v, i) => v + (i % 2)), curve, amount));
assert.ok(half.every((g, i) => Math.abs(g) <= Math.abs(full[i]) + .05));

// ---- Roles
const role = (name, kind = 7, inst = 'audio') => guessRole({ name, kind, inst });
assert.deepEqual(['Барабани', 'Бас 808', 'Акорди', 'Мелодія', 'Атмосфера', 'Перкусія', 'Вокал'].map((n, i) =>
  role(n, i, ['drum', 'synth', 'sample', 'fm', 'synth', 'drum', 'audio'][i])),
['drums', 'bass', 'chords', 'melody', 'pad', 'percussion', 'vocal']);
assert.deepEqual(['Lead vocal', 'Backing vocals', 'Trap loop', 'Sub', 'Guitar L', 'Strings', 'Riser', 'Take 4'].map(n => role(n)),
  ['vocal', 'backing', 'drums', 'bass', 'chords', 'pad', 'other', 'other']);
assert.equal(role('Lead vocal', 0, 'drum'), 'drums', 'a drum instrument is never a voice');
assert.equal(role('Take', 6), 'vocal', 'a recorded track without a clear name');

// ---- One part
const flat = { lufs: -20, peak: -6, crest: 14, bands: [-12, -8, -7, -8, -9, -10, -13, -16] };
assert.equal(partTone('bass', flat, true).highpass, 0, 'the bass keeps its low end');
assert.equal(partTone('chords', flat, false).highpass, 100);
assert.equal(partTone('chords', { ...flat, bands: [-40, -20, -7, -8, -9, -10, -13, -16] }, false).highpass, 0, 'nothing to cut');
assert.deepEqual(partTone('chords', flat, true).gains, [0, 0, 0, 0, 0, -1.5, 0, 0], 'room for the voice');
assert.deepEqual(partTone('drums', flat, true), { highpass: 0, gains: Array(8).fill(0), reasons: [] });
const muddy = partTone('melody', { ...flat, bands: [-40, -12, -1, -12, -12, -16, -22, -30] }, false);
assert.ok(muddy.gains[2] <= -1.5 && muddy.gains[2] >= -4 && muddy.reasons.includes('mud'));
assert.ok(partTone('vocal', { ...flat, bands: [-40, -20, -10, -8, -9, -10, -2, -16] }, true).gains[6] < 0, 'harsh');
assert.ok(partTone('vocal', { ...flat, bands: [-40, -10, -4, -5, -9, -16, -28, -34] }, true).gains[7] > 0, 'dull');
assert.equal(partPressure('pad', { ...flat, crest: 30 }), 0);
assert.equal(partPressure('vocal', { ...flat, crest: 9 }), 0, 'already even');
assert.equal(partPressure('vocal', flat), .25);
assert.equal(partPressure('vocal', { ...flat, lufs: -40 }), .4);
assert.equal(partPressure('vocal', { ...flat, lufs: -8 }), .1);
assert.deepEqual(partPans(['drums', 'bass', 'vocal', 'pad', 'chords', 'melody', 'backing', 'backing', 'chords']),
  [0, 0, 0, 0, -.22, .18, -.45, .45, .22]);
for (const kind of mixSpaces) {
  assert.equal(roleSpace('bass', kind), 0);
  assert.ok(mixRoles.every(r => kind === 'dry' ? roleSpace(r, kind) === 0 : r === 'bass' || roleSpace(r, kind) > 0));
}

// ---- Cards
const user = [{ id: 'eq', v: 2, on: true }, { id: 'delay', v: .2, on: true }];
const tone = partTone('chords', flat, true), first = mixRack(user, tone, .2, .1);
assert.deepEqual(first.map(f => [f.id, !!f.auto]), [['highpass', true], ['eq8', true], ['comp', true], ['eq', false], ['delay', false], ['verb', true]]);
assert.ok(Math.abs(20 * 1000 ** first[0].v - 100) < 1);
assert.deepEqual(ownRack(first), user, 'the next run starts from the cards of the user');
assert.deepEqual(mixRack(ownRack(first), tone, .2, .1), first, 'a second run does not add cards');
const wet = mixRack([{ id: 'comp', v: .4, on: true }, { id: 'verb', v: .5, on: true }], { highpass: 0, gains: Array(8).fill(0) }, .2, .1);
assert.deepEqual(wet, [{ id: 'comp', v: .4, on: true }, { id: 'verb', v: .1, on: true }], 'one compressor and one reverb');

// ---- Faders
const parts = [{ role: 'drums', lufs: -18, locked: false }, { role: 'bass', lufs: -24, locked: false }, { role: 'pad', lufs: -30, locked: false }];
const after = (list, faders) => list.map((p, i) => p.lufs + faderDb(faders[i]));
const levels = after(parts, mixFaders(parts, 'pop'));
assert.ok(Math.abs(levels[0] - levels[1] - 2) < .1 && Math.abs(levels[0] - levels[2] - 10) < .1, levels.join());
assert.ok(mixFaders(parts, 'pop').every(v => v <= 1.2 + 1e-9));
const quiet = mixFaders([{ role: 'vocal', lufs: -45, locked: false }, { role: 'drums', lufs: -14, locked: false }], 'pop');
assert.ok(quiet[0] <= 1.2 && quiet[1] >= .03);
const sparse = [...parts, { role: 'percussion', lufs: -45, locked: false }];
assert.deepEqual(mixFaders(sparse, 'pop').slice(0, 3), mixFaders(parts, 'pop'), 'a very quiet part in the background does not pull the mix down');
assert.equal(mixFaders(sparse, 'pop')[3], 1.2);
const locked = [{ role: 'drums', lufs: -12, locked: true }, { role: 'bass', lufs: -20, locked: false }];
const beside = mixFaders(locked, 'pop');
assert.equal(beside[0], null, 'a locked fader does not move');
assert.ok(Math.abs(-20 + faderDb(beside[1]) - (-12 - 2)) < 3.5, 'the others follow the locked track as far as the fader goes');
assert.ok(Math.abs(roleLoudness('backing', 'pop', 2) - roleLoudness('backing', 'pop') + 3.01) < .01);
assert.equal(headroomGain(-9), 1);
assert.ok(Math.abs(headroomGain(0) - .501) < .001);

// ---- Where to measure
const note = (s, d, v = 1) => ({ s, d, v });
assert.deepEqual(busiestRange([note(0, 4), note(64, 32), note(100, 8)], 16, 4), [48, 112], 'the earliest of equal windows');
assert.deepEqual(busiestRange([note(0, 256)], 16, 4), [0, 64]);
assert.deepEqual(busiestRange([], 4, 8), [0, 64]);
assert.deepEqual(busiestRange([{ ...note(0, 16), muted: true }, note(32, 1)], 4, 1), [32, 48]);
console.log('PASS tone bands, genre curves, match limits, roles, equalizer, pressure, pan, cards, faders, measured range');
