import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PAD_BARS, handPads, padPitches, padTake } from '../src/core/hand-pads.ts';
import { scale } from '../src/core/music-theory.ts';

after(() => console.log('PASS hand pads: every touch is in the key, the harmony goes through four bars, the same note counts once'));

const tones = ['major', 'minor'].flatMap(mode => Array.from({ length: 12 }, (_, key) => ({ key, mode })));
const inKey = (n, { key, mode }) => scale[mode].includes((n - key + 120) % 12);

test('bass, chord and melody are in every key and stay in one place of the keyboard', () => {
  for (const tone of tones) for (let bar = 0; bar < PAD_BARS; bar++) {
    const [bass] = padPitches('bass', tone, bar, 0), chord = padPitches('chord', tone, bar, 0);
    assert.ok(inKey(bass, tone) && bass >= 31 && bass < 43);
    assert.ok(chord.length === 3 && new Set(chord).size === 3 && chord.every(n => inKey(n, tone) && n >= 55 && n < 67));
    assert.ok(chord.some(n => n % 12 === bass % 12), 'the bass is the root of the chord');
    for (let turn = 0; turn < 9; turn++) {
      const [note] = padPitches('melody', tone, bar, turn);
      assert.ok(inKey(note, tone) && note >= 64 && note <= 87, `${note}`);
    }
  }
});

test('the four bars have four chords and begin at home', () => {
  const home = { key: 0, mode: 'major' }, roots = [0, 1, 2, 3].map(bar => padPitches('bass', home, bar, 0)[0] % 12);
  assert.deepEqual(roots, [0, 7, 9, 5]);
  assert.deepEqual([0, 1, 2, 3].map(bar => padPitches('bass', { key: 9, mode: 'minor' }, bar, 0)[0] % 12), [9, 5, 0, 7]);
  assert.deepEqual(padPitches('chord', home, 4, 0), padPitches('chord', home, 0, 0), 'the fifth bar is the first one again');
});

test('the melody moves by small steps', () => {
  const way = Array.from({ length: 16 }, (_, turn) => padPitches('melody', { key: 0, mode: 'major' }, 0, turn)[0]);
  assert.ok(way.every((n, i) => !i || n !== way[i - 1] && Math.abs(n - way[i - 1]) <= 4), way.join());
});

test('drums are hits, a short touch of a key is still a note, the same note counts once', () => {
  const list = [], note = (n, s, d) => ({ n, s, d, v: .8, lap: 0 });
  padTake(list, note(36, 0, 3), true, 64);
  padTake(list, note(36, 0, .2), true, 64);
  padTake(list, note(60, 4, .3), false, 64);
  padTake(list, note(60, 63, 9), false, 64);
  assert.deepEqual(list.map(({ n, s, d }) => [n, s, d]), [[36, 0, 1], [60, 4, 2], [60, 63, 1]]);
  assert.deepEqual(handPads.map(pad => pad.kind), [0, 0, 0, 1, 2, 3]);
});
