import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { bandLevels, eqBands, eqResponse, matchGains } from '../src/core/match-eq.ts';

after(() => console.log('PASS match EQ: band levels, response of the equalizer, gains'));

const buffer = (levels, seconds = 2, rate = 48000) => {
  const a = Float32Array.from({ length: rate * seconds }, (_, i) => levels.reduce((sum, db, b) => sum + 10 ** (db / 20) * .1 * Math.sin(2 * Math.PI * eqBands[b] * i / rate), 0));
  return { sampleRate: rate, numberOfChannels: 2, getChannelData: () => a };
};
const close = (a, b, limit, text) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= limit, `${text} ${i}: ${v} ${b[i]}`));

test('levels of single tones, loudness does not matter', () => {
  const levels = [0, -3, -6, -9, -12, -15, -18, -21];
  close(bandLevels(buffer(levels)), levels, .3, 'band');
  close(bandLevels(buffer(levels.map(v => v - 20))), levels, .3, 'quiet band');
  assert.equal(bandLevels(buffer([])), null);
});

test('the response of one band is its gain', () => {
  for (let i = 1; i < 7; i++) assert.ok(Math.abs(eqResponse(eqBands.map((_, k) => k === i ? 5 : 0), eqBands[i]) - 5) < 1e-6);
  assert.ok(Math.abs(eqResponse([6, 0, 0, 0, 0, 0, 0, 0], 60) - 3) < .05 && Math.abs(eqResponse([6, 0, 0, 0, 0, 0, 0, 0], 5) - 6) < .1, 'a shelf has half of its gain at its frequency');
  assert.ok(Math.abs(eqResponse([0, 0, 0, 0, 0, 0, 0, -6], 20000) + 6) < .3);
});

test('the gains go three quarters of the way and stay within 6 dB', () => {
  const mix = [0, -4, -8, -8, -10, -14, -18, -24], same = matchGains(mix, mix.map(v => v - 7));
  assert.deepEqual(same, Array(8).fill(0));
  const reference = mix.map((v, i) => v + [0, 0, 4, 0, 0, -4, 0, 0][i]), gains = matchGains(mix, reference);
  close(eqBands.map(hz => eqResponse(gains, hz)), [0, 0, 3, 0, 0, -3, 0, 0], .6, 'result');
  assert.ok(matchGains(mix, mix.map((v, i) => i === 3 ? v + 40 : v)).every(g => Math.abs(g) <= 6));
  assert.equal(matchGains([...mix.slice(0, 7), -90], reference)[7], 0, 'an empty band is not raised');
});
