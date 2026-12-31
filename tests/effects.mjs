import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { amountRange, effectIds, effectNumbers, inPath, newEffect, readEffectFields, readStripFields, sourceTrack, tidyLinks, validEffectFields, validStripFields } from '../src/core/effects.ts';
import { duckDepth, filterHz } from '../src/core/effect-nodes.ts';
import { compressorFrames, effectFrames, keyFrames, mixDelays } from '../src/core/audio-timing.ts';

after(() => console.log('PASS rack effects: fields, sidechain links, delays'));

const flat = v => [{ s: 0, v }];

test('a new effect passes the check of the server and nothing is added to an old one', () => {
  for (const id of effectIds) {
    const f = newEffect(id), [min, max] = amountRange(id);
    assert.ok(validEffectFields(f) && f.v >= min && f.v <= max, id);
    assert.deepEqual(readEffectFields(f), f.set ? { set: f.set } : {}, id);
    assert.deepEqual(readEffectFields({ id, v: f.v, on: true }), {}, id);
  }
  for (const id of ['eq', 'comp', 'delay', 'limit', 'highpass']) assert.deepEqual(Object.keys(newEffect(id)), ['id', 'v', 'on']);
});

test('wrong fields are refused by the server and repaired in a file', () => {
  for (const bad of [{ id: 'comp', set: {} }, { id: 'filter', set: { res: 2 } }, { id: 'filter', set: { cut: 1 } }, { id: 'filter', set: [] }, { id: 'util', set: { width: '1' } },
    { id: 'filter', set: { constructor: 1 } }, { id: 'filter', set: null }, { id: 'verb', source: 'abc' }, { id: 'duck', source: 'A b' }, { id: 'duck', source: 3 },
    { id: 'verb', curve: [] }, { id: 'verb', curve: flat(1.1) }, { id: 'limit', curve: flat(0) }]) assert.equal(validEffectFields(bad), false, JSON.stringify(bad));
  assert.ok(validEffectFields({ id: 'eq', curve: flat(-12) }) && validEffectFields({ id: 'util', curve: flat(2) }));
  assert.deepEqual(readEffectFields({ id: 'filter', set: { res: 7, cut: 1, type: 'x' }, source: 'abc', curve: flat(3) }), { set: { res: 1 }, curve: flat(1) });
  assert.deepEqual(readEffectFields({ id: 'duck', set: 5, source: 'abc' }), { source: 'abc' });
  assert.deepEqual(readEffectFields({ id: 'duck', source: '<b>' }), {});
  assert.ok(validStripFields({}) && validStripFields({ curves: { vol: flat(1) }, link: 'k1' }));
  for (const bad of [{ curves: null }, { curves: {} }, { link: '' }, { link: 'a'.repeat(25) }]) assert.equal(validStripFields(bad), false);
  const strip = { curves: { vol: [] }, link: 7 };
  readStripFields(strip);
  assert.deepEqual(strip, {});
  assert.ok(Object.values(effectNumbers).every(set => Object.values(set).every(n => n.value >= n.min && n.value <= n.max)));
});

const song = () => {
  const tracks = ['kick', 'bass', 'pad'].map(name => ({ name, rack: [] }));
  tracks[0].link = 'k1';
  tracks[1].rack.push({ id: 'duck', v: .7, on: true, source: 'k1' });
  return { tracks, master: { rack: [] } };
};
const source = x => x.tracks[sourceTrack(x, x.tracks.find(t => t.name === 'bass').rack[0])]?.name;

test('a sidechain follows its source and never moves on to another track', () => {
  const moved = song();
  moved.tracks.reverse();
  tidyLinks(moved);
  assert.equal(source(moved), 'kick');

  const copied = song();
  copied.tracks.push({ ...structuredClone(copied.tracks[0]), name: 'copy' });
  tidyLinks(copied);
  assert.equal(source(copied), 'kick');
  assert.ok(!('link' in copied.tracks[3]));

  const gone = song();
  gone.tracks.shift();
  tidyLinks(gone);
  assert.deepEqual(gone.tracks[0].rack[0], { id: 'duck', v: .7, on: true });
  assert.equal(source(gone), undefined);
  gone.tracks.push({ name: 'new', rack: [], link: 'k1' });
  tidyLinks(gone);
  assert.equal(source(gone), undefined, 'a later track with the same link is not taken');

  const unused = song();
  unused.tracks[1].rack = [];
  tidyLinks(unused);
  assert.ok(!('link' in unused.tracks[0]), 'an unused link goes away');

  const itself = song();
  itself.tracks[0].rack.push({ id: 'duck', v: 1, on: true, source: 'k1' });
  tidyLinks(itself);
  assert.ok(!itself.tracks[0].rack[0].source && source(itself) === 'kick');

  const master = song();
  master.tracks[1].rack = [];
  master.master.rack.push({ id: 'duck', v: 1, on: true, source: 'k1' });
  tidyLinks(master);
  assert.equal(sourceTrack(master, master.master.rack[0]), 0);

  const old = { tracks: [{ rack: [{ id: 'comp', v: 1, on: true }] }], master: { rack: [] } }, before = JSON.stringify(old);
  tidyLinks(old);
  assert.equal(JSON.stringify(old), before);
});

test('only effects in the signal path delay the mix, and a curve keeps them in it', () => {
  const rate = 48000, comp = compressorFrames(rate), x = rack => ({ tracks: [{ rack }, { rack: [] }], master: { rack: [] } });
  assert.equal(effectFrames({ id: 'comp', v: 0, on: true }, rate), 0);
  assert.equal(effectFrames({ id: 'comp', v: 0, on: true, curve: flat(.5) }, rate), comp);
  assert.equal(effectFrames({ id: 'comp', v: 0, on: false, curve: flat(.5) }, rate), 0);
  assert.equal(mixDelays(x([{ id: 'comp', v: 0, on: true, curve: flat(0) }]), -1, rate, false).tracks[1], comp);
  for (const id of ['duck', 'deess', 'denoise', 'filter', 'util', 'double']) {
    assert.equal(mixDelays(x([newEffect(id)]), -1, rate, false).total, 0, id);
    assert.equal(inPath({ id, v: 0, on: true }), id === 'filter' || id === 'util', id);
  }
  // Aligned tracks: the key of a sidechain waits exactly as long as the sound before the effect.
  assert.equal(keyFrames(288, 0, 288, 0), 0);
  assert.equal(keyFrames(288, 0, 0, 288), 288);
  assert.equal(keyFrames(0, 0, 288, 0), 0, 'it can not come earlier than its source');
});

test('levels of the sidechain and of the filter', () => {
  assert.deepEqual([0, .01, 10 ** (-12 / 20), 1].map(v => +duckDepth(v).toFixed(6)), [0, 0, 1, 1]);
  assert.ok(Math.abs(duckDepth(10 ** (-26 / 20)) - .5) < 1e-9);
  assert.deepEqual([0, 1 / 3, 1].map(v => Math.round(filterHz(v))), [20, 200, 20000]);
});
