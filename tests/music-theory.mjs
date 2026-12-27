import assert from 'node:assert/strict';
import { pitch, mid, nearest, schemes, sections } from '../src/core/music-theory.ts';

assert.deepEqual([0, 60, 61, 127].map(pitch), ['C-1', 'C4', 'C#4', 'G9']);
assert.equal(mid({key:0, mode:'major'}, -1), 47);
assert.equal(mid({key:2, mode:'minor'}, 2, 60), 65);
assert.equal(nearest(61, 0, 'major'), 60);
assert.equal(nearest(0, 1, 'minor'), 1);
assert.equal(nearest(127, 2, 'major'), 127);

for (const mode of ['major', 'minor']) {
  for (let key = 0; key < 12; key++) {
    for (let degree = -21; degree <= 21; degree++) {
      const n = mid({key, mode}, degree);
      assert.equal(mid({key, mode}, degree + 7), n + 12);
      assert.equal(nearest(n, key, mode), n);
    }
  }
}

assert.equal(schemes.length, 7);
for (const [index, scheme] of schemes.entries()) {
  for (let length = 1; length <= 512; length++) {
    const parts = sections(index, length);
    assert.equal(parts.map(p => p.id).join(''), scheme.slice(0, length));
    let cursor = 0;
    for (const part of parts) {
      assert.equal(part.start, cursor);
      assert.ok(Number.isInteger(part.bars) && part.bars > 0);
      cursor += part.bars;
    }
    assert.equal(cursor, length);
  }
}
console.log('PASS MIDI names, scale degrees, nearest pitch and section boundaries');
