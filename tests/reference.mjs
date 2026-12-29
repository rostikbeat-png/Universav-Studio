import assert from 'node:assert/strict';
import { referenceName, references, soundFacts } from '../server/reference.ts';
import { beatFacts } from '../src/core/beat.ts';

// Facts about an artist from Wikipedia. The network is a fake here.
for (const [given, name] of [['Travis Scott', 'Travis Scott'], ['  Future   (rapper) ', 'Future (rapper)'], ['A$AP Rocky', 'A$AP Rocky'], ['Скриптоніт', 'Скриптоніт'],
  ['', ''], [null, ''], [{}, ''], ['x'.repeat(81), ''], ['a|b', ''], ['https://evil.invalid', ''], ['me@mail.com', ''], ['<b>', ''], ['a\u0000b', '']]) assert.equal(referenceName(given), name);

const article = `Test Artist (born 1990) is an American rapper and record producer. His album sold a million copies and won awards. He is known for a dark sound with heavy 808 bass.

== Life ==
He was born in a city. He plays piano in church with a drum and bass trio.

== Artistry ==
=== Influences ===
He grew up with soul.
=== Musical style ===
His beats use slow tempos, organ samples and distorted synths. He likes dogs. An unfinished line about bass and drums
=== Voice ===
Auto-Tune and reverb make an atmospheric sound.

== Awards ==
The production style of the drums won an award.`;
const facts = soundFacts(article);
assert.match(facts, /^His beats use slow tempos, organ samples and distorted synths\. .*He is known for a dark sound with heavy 808 bass\.$/);
assert.ok(!/album|dogs|church|unfinished|award/.test(facts), facts);
assert.equal(soundFacts('Paris is the capital of France. It has a dark sound and heavy bass.'), '', 'an article about something else');
assert.equal(soundFacts('Future Music is a magazine about music. It reviews bass and drum samples.'), '');
assert.ok(soundFacts(article.replace('He likes dogs.', 'The beats have dark bass and drums. '.repeat(3) + 'Other dark synths and strings play. '.repeat(1) + Array.from({ length: 60 }, (_, i) => `Beat ${i} has dark drums and bass.`).join(' '))).length <= beatFacts);

let now = 1e9, sent = [], pages = {}, reply;
const send = async (url, options) => {
  sent.push(new URL(url));
  assert.ok(options.redirect === 'error' && options.signal && options.headers['User-Agent'] && !/@/.test(JSON.stringify(options.headers)));
  if (reply) return reply();
  const q = new URL(url).searchParams, title = q.get('titles') ?? 'search:' + q.get('gsrsearch').split(' rapper OR')[0], extract = pages[title];
  return Response.json({ query: { pages: [extract ? { title: extract.title ?? title.replace('search:', ''), extract: extract.text ?? extract } : { title, missing: true }] } });
};
const make = () => references({ send, clock: () => now });
let find = make();
pages = { 'Test Artist': article, 'search:Slip': { title: 'Slip (rapper)', text: article }, 'search:Test Artiste': { title: 'Test Artist', text: article } };
assert.deepEqual(await find(1, 'Test Artist'), { title: 'Test Artist', text: facts });
assert.deepEqual([sent.length, sent[0].origin, sent[0].searchParams.get('titles')], [1, 'https://en.wikipedia.org', 'Test Artist']);
await find(2, 'test artist');
assert.equal(sent.length, 1, 'known answers are not asked again');
assert.equal((await find(1, 'Slip')).title, 'Slip (rapper)', 'the search helps when there is no such article');
assert.equal(await find(1, 'Test Artiste'), null, 'another artist');
await assert.rejects(find(1, 'https://evil.invalid'), e => e.status === 400);
for (let i = 0; i < 3; i++) await find(1, 'Test Artist' + ' '.repeat(i));
assert.equal(sent.length, 5);
// Never more than 8 requests a minute for all accounts, and silence for as long as Wikipedia asks.
await find(3, 'Nobody 1');
await assert.rejects(find(4, 'Nobody 2'), e => e.status === 502);
assert.equal(sent.length, 8);
now += 61000;
reply = () => new Response('slow down', { status: 429, headers: { 'retry-after': '100' } });
await assert.rejects(find(5, 'Nobody 3'), e => e.status === 502);
reply = null; now += 90000;
await assert.rejects(find(5, 'Nobody 3'), e => e.status === 502);
assert.equal(sent.length, 9);
now += 11000;
assert.equal(await find(5, 'Nobody 3'), null);
// Broken and too large answers.
for (reply of [() => new Response('x'), () => Response.json({ error: {} }), () => new Response('y'.repeat(2_000_001)), () => { throw Error('PRIVATE'); }]) {
  now += 61000;
  await assert.rejects(find(6, 'Broken'), e => e.status === 502 && !/PRIVATE/.test(e.message));
}
reply = null; now += 61000; find = make();
for (let i = 0; i < 6; i++) { await find(7, 'Test Artist').catch(() => {}); }
console.log('PASS facts from Wikipedia: only a public name leaves, sentences about the sound, one kept answer, limits, failures');
