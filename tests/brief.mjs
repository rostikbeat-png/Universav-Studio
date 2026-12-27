import assert from 'node:assert/strict';
import { safeBrief } from '../server/brief.ts';

for (const prompt of ['створи новий біт 120', 'Original instrumental C# 120 16', 'ＰＩＡＮＯ']) {
  assert.equal(safeBrief(prompt, true), true, prompt);
}
for (const prompt of ['', 'artist name', 'beat 181', 'C D', 'beat 120 16 32']) {
  assert.equal(safeBrief(prompt, true), false, prompt);
}
assert.equal(safeBrief('зменш гучність', false), true);
for (const prompt of ['скопіюй мотив', 'copy the hook', 'C4 D4 E4']) {
  assert.equal(safeBrief(prompt, false), false, prompt);
}
console.log('PASS bilingual brief validation, normalization, numeric limits and copy guards');
