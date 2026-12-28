import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { soundFinder } from '../src/core/sound-search.ts';
import { mixAdvice } from '../src/core/mix-advice.ts';

const { read, find, order, distinct } = soundFinder;
const pack = JSON.parse(readFileSync('src/pack.json', 'utf8'));
const sound = Object.fromEntries(pack.map(e => [e.id, e]));
const top = (text, count = 10, list = pack) => find(read(text), list).hits.slice(0, count);
const cats = text => [...new Set(top(text).map(h => sound[h.id].cat))];

// The same request in both languages gives the same sounds in the same order.
for (const [uk, en, wanted] of [
  ['бочка', 'kick', ['Бочка']], ['малий барабан', 'snare drum', ['Малий']], ['бас', 'bass', ['Контрабас']],
  ['піаніно', 'piano', ['Піаніно']], ['струнні', 'strings', ['Струнні']], ['перкусія', 'percussion', ['Перкусія']],
  ['скрипка', 'violins', ['Скрипка']], ['дзвіночки', 'bells', ['Дзвони']], ['бас-барабан', 'bass drum', ['Бочка']],
  ['темний бас', 'dark bass', ['Контрабас']], ['клеп', 'clap', ['Шейкер', 'Малий', 'Перкусія']], ['хет', 'hi-hat', ['Метал']],
]) {
  assert.deepEqual(cats(uk), wanted, uk);
  assert.deepEqual(find(read(uk), pack).hits, find(read(en), pack).hits, uk + ' = ' + en);
}
// Ukrainian endings and both kinds of apostrophe are the same word.
for (const text of ['скрипки', 'скрипкою', 'дай мені звук скрипки']) assert.deepEqual(top(text), top('скрипка'), text);
assert.deepEqual(top('фортеп’яно'), top("фортеп'яно"));
assert.deepEqual(top('фортеп’яно'), top('піаніно'));

// Whole words only.
for (const text of ['поп', 'попередньому', 'тому', 'басейн', 'падає', 'барабулька', 'органічний', 'bassoon', 'pianola', 'keyless']) {
  const found = find(read(text), pack);
  assert.deepEqual([found.hits, found.missing], [[], [text]], text);
}
// "малий" is a snare only when no other sound is named.
assert.deepEqual(cats('малий'), ['Малий']);
assert.deepEqual(cats('малий бас'), ['Контрабас']);

// Nothing found, partly found and not asked.
assert.deepEqual(find(read('гітара'), pack), { hits: [], missing: ['гітара'], near: [] });
const mixed = find(read('гітара та скрипка'), pack);
assert.deepEqual([mixed.missing, sound[mixed.hits[0].id].cat], [['гітара'], 'Скрипка']);
for (const text of ['', '   ', 'знайди мені звук', '!?']) assert.deepEqual(find(read(text), pack), { hits: [], missing: [], near: [] }, text);
// The library has no 808, clap or hat: the closest sounds are marked.
for (const text of ['808', 'клеп', 'hat']) {
  const found = find(read(text), pack);
  assert.ok(found.near[0] === text && found.hits.length && found.hits.every(h => h.near), text);
}
assert.ok(find(read('бас'), pack).hits.every(h => !h.near));

// Tempo is known only for loops. The closest comes first, a single sound promises no tempo.
for (const text of ['луп 120 BPM', 'loop 120', '120 bpm']) assert.equal(sound[top(text, 1)[0].id].bpm, 120, text);
assert.deepEqual(find(read('бочка 120 bpm'), pack).missing, ['120 BPM']);
assert.deepEqual([read('808').tempo, read('темп 90').tempo, read('900 bpm').tempo], [null, 90, null]);
// Notes and the way of playing.
assert.ok(top('piano C4', 4).every(h => sound[h.id].n === 60));
assert.ok(top('скрипка піцикато').every(h => /Pizz/.test(sound[h.id].name)));
assert.ok(top('тихе піаніно').every(h => /_pp_/.test(sound[h.id].name)));

// Several sounds take turns, and every run gives the same order.
assert.deepEqual(top('бочка і скрипка', 4).map(h => sound[h.id].cat), ['Бочка', 'Скрипка', 'Бочка', 'Скрипка']);
assert.deepEqual(find(read('барабани'), pack), find(read('барабани'), pack));

// Measured order. A sound that was not measured is last and never called dark.
const three = top('бас', 3), measures = new Map([[three[0].id, { seconds: 2, brightness: 900 }], [three[1].id, { seconds: 1, brightness: 200 }]]);
assert.deepEqual(read('темний довгий бас').qualities, ['dark', 'long']);
const ids = (...n) => n.map(i => three[i].id);
assert.deepEqual(order(three, ['dark'], measures).map(h => h.id), ids(1, 0, 2));
assert.deepEqual(order(three, ['bright'], measures).map(h => h.id), ids(0, 1, 2));
assert.deepEqual(order(three, ['short'], measures).map(h => h.id), ids(1, 0, 2));
assert.deepEqual(order(three, [], measures), three);
// A second take of the same hit waits until all other sounds of the same score were shown. No sound is lost.
const takes = distinct(find(read('малий барабан'), pack).hits, sound), names = takes.map(h => sound[h.id].name.replace(/[_-]?\d+$/, ''));
assert.equal(new Set(names.slice(0, 10)).size, 10, names.slice(0, 10).join());
assert.deepEqual(takes.map(h => h.id).sort(), find(read('малий барабан'), pack).hits.map(h => h.id).sort());

// The user's own sounds are found by name and tags in either language.
const own = { id: 'u1', cat: 'Власні', name: 'Guitar_Take2', tags: 'теплі гітари', n: 60, bpm: 0 };
for (const text of ['гітара', 'guitar', 'теплі', 'take']) assert.equal(top(text, 1, [...pack, own])[0]?.id, 'u1', text);
assert.equal(top('808', 1, [{ ...own, name: 'My 808', tags: '' }])[0].near, false);
assert.equal(top('поп', 1, [{ ...own, name: 'Попередній дубль', tags: '' }]).length, 0);
// The word for an online catalogue is English.
assert.deepEqual(['темне піаніно', 'клеп', 'kazoo', 'абракадабра'].map(q => read(q).online), ['piano', 'clap', 'kazoo', '']);

// Advice: fixed limits, the numbers they come from, nothing from a weak estimate.
const calm = { scope: 'mix', lufs: -14, peak: -3, crest: 12, low: 50, mid: 35, high: 15, tempo: null, projectBpm: 120 };
const advice = change => mixAdvice({ ...calm, ...change }).map(a => a.id);
assert.deepEqual(advice({}), ['peakOk', 'balanceOk']);
assert.deepEqual(mixAdvice({ ...calm, peak: 1.4, low: 84 }), [{ id: 'over', value: 1.4, limit: 0 }, { id: 'low', value: 84, limit: 78 }]);
assert.deepEqual(advice({ peak: 0 }), ['tight', 'balanceOk']);
assert.deepEqual(advice({ peak: null, lufs: null, low: null, mid: null, high: null, crest: null }), ['silent']);
assert.deepEqual(advice({ scope: 'clip', lufs: null, low: null, mid: null, high: null, crest: null }), ['short', 'peakOk']);
assert.deepEqual(advice({ peak: 2, low: 80, crest: 5, lufs: -6 }).length, 3);
const clip = { scope: 'clip', peak: -3 };
assert.deepEqual(advice({ ...clip, tempo: { bpm: 100, confidence: .9 } })[0], 'tempo');
for (const tempo of [{ bpm: 100, confidence: .5 }, { bpm: 60, confidence: 1 }, { bpm: 240, confidence: 1 }, { bpm: 121, confidence: 1 }])
  assert.ok(!advice({ ...clip, tempo }).includes('tempo'), JSON.stringify(tempo));
assert.ok(!advice({ scope: 'track', lufs: -30, crest: 3, high: 1 }).some(id => ['quiet', 'squashed', 'dull'].includes(id)), 'a single track is not judged as a mix');
console.log('PASS sound search in both languages: whole words, closest and missing sounds, tempo, notes, measured order, own sounds, advice limits');
