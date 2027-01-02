import assert from 'node:assert/strict';
import { balanceActions, effectActions, explainTerm, levelActions, readWish } from '../src/core/producer-wish.ts';
import { assistantSnapshot } from '../src/core/song-snapshot.ts';
import { createProjectCommands } from '../src/core/project-commands.ts';
import { project } from './project.mjs';

// Plain words without a model.
const jobs = (text, ...expected) => assert.deepEqual(readWish(text).map(({ wish: _, ...job }) => job), expected, text);
jobs('Що таке компресор?', { op: 'explain', term: 'compressor' });
jobs('What does an EQ do?', { op: 'explain', term: 'eq' });
jobs('Що є в цій пісні?', { op: 'describe' });
jobs('побудуй пісню крок за кроком', { op: 'song' });
jobs('експорт mp3', { op: 'export', kind: 'mp3' });
jobs('export the tracks as stems', { op: 'export', kind: 'stems' });
jobs('розділи доріжку 3 на стеми', { op: 'stems', track: 3 });
jobs('перетвори наспів на ноти', { op: 'notes' });
jobs('збалансуй доріжки', { op: 'balance' });
jobs('виміряй гучність', { op: 'measure' });
jobs('mix & master', { op: 'master' });
jobs('додай барабани й бас у такти 5-12', { op: 'part', role: 'drums', from: 5, to: 12, mode: 'add' }, { op: 'part', role: 'bass', from: 5, to: 12, mode: 'add' });
jobs('напиши качовий бас під бочку', { op: 'part', role: 'bass' });
jobs('rewrite the bass on track 2 bars 1 to 4', { op: 'part', role: 'bass', from: 1, to: 4, track: 2, mode: 'replace' });
assert.deepEqual(readWish('напиши бас у приспів', [{ id: 'v', start: 0, bars: 4 }, { id: 'h', start: 4, bars: 8 }])[0], { op: 'part', role: 'bass', from: 5, to: 12, wish: 'напиши бас у приспів' });
assert.equal(readWish('add drums to the bridge', [{ id: 'v', start: 0, bars: 4 }])[0].from, 0, 'no such section');
jobs('Створи темний трап, 140 BPM', { op: 'beat' });
jobs('make a lo-fi beat', { op: 'beat' });
jobs('зроби біт у стилі Travis Scott', { op: 'beat' });
// A new beat may be described at length, and the song that is open is a place, not the thing to make.
jobs('зроби біт як у Дрейка, повільний, з піаніно і м\'яким басом', { op: 'beat' });
jobs('хочу трек у стилі Travis Scott, темний, 140', { op: 'beat' });
jobs('make a beat like Drake with piano and soft bass', { op: 'beat' });
for (const text of ['зроби біт темним', 'зроби цей біт у стилі дрил', 'make the beat slower', 'додай гітару']) jobs(text);
jobs('додай бас у трек', { op: 'part', role: 'bass', mode: 'add' });
jobs('add drums to the song', { op: 'part', role: 'drums', mode: 'add' });
jobs('зроби барабани під цей біт', { op: 'part', role: 'drums' });
jobs('зроби мелодію більш сумною', { op: 'part', role: 'lead', mode: 'replace' });
// An effect is not a new part, and a part with an effect is not an effect.
const fx = (effect, change, amount, ...roles) => ({ op: 'effect', effect, change, amount, roles });
jobs('додай реверб на мелодію', fx('verb', 'add', 25, 'lead'));
jobs('на мелодію додай трохи дилею 40', fx('delay', 'add', 40, 'lead'));
jobs('прибери реверб з мелодії', fx('verb', 'off', 25, 'lead'));
jobs('add more distortion to the bass', fx('drive', 'more', 25, 'bass'));
jobs('додай мелодію з ревербом', { op: 'part', role: 'lead', mode: 'add' });
jobs('зроби бас тихішим', { op: 'level', up: false, roles: ['bass'] });
jobs('add reverb to track 7', { ...fx('verb', 'add', 25), track: 7 });
jobs('додай ревер 40 на доріжку 7', { ...fx('verb', 'add', 40), track: 7 });
jobs('make everything louder', { op: 'level', up: true, roles: [] });
assert.equal(readWish('знайди звук: теплий бас')[0].wish, 'теплий бас');
// The rules do not guess: these need a model or another part of the studio.
for (const text of ['напиши вірш про море', 'new melody with average velocity', 'зміни мелодію у попередньому такті', 'темп 124', 'зроби цей трек темнішим', 'make this song darker', 'зроби трап швидшим', '', 'трапилося диво']) jobs(text);
for (const language of ['uk', 'en']) for (const term of ['compressor', 'eq', 'reverb', 'delay', 'limiter', 'lufs', 'swing', 'quantize', 'pan', 'saturation'])
  assert.equal(/[а-яіїєґ]/i.test(explainTerm(term, language)), language === 'uk', term);
assert.equal(explainTerm('constructor', 'uk'), '');

const song = structuredClone(project), note = (n, s, d = 1) => ({ n, s, d, v: .8 });
Object.assign(song, { name: 'PRIVATE SONG', lyrics: 'PRIVATE LYRICS', sections: [{ id: 'v', start: 0, bars: 4, title: 'PRIVATE TITLE' }, { id: 'h', start: 4, bars: 4 }] });
song.tracks.forEach(t => { t.name = 'PRIVATE TRACK'; });
Object.assign(song.tracks[0], { inst: 'drum', kind: 0, notes: [note(36, 0), note(36, 16), note(38, 80)] });
Object.assign(song.tracks[1], { kind: 1, vol: .5, notes: [note(36, 0)], rack: [{ id: 'verb', v: .2, on: true }, { id: 'eq', v: -3, on: false }] });
const locked = { ...structuredClone(song.tracks[1]), lock: true };
song.tracks = [song.tracks[0], song.tracks[1], locked];

// What a model sees: numbers and fixed words.
const seen = assistantSnapshot(song);
assert.doesNotMatch(JSON.stringify(seen), /PRIVATE/);
assert.deepEqual([seen.bars, seen.sections, seen.lockedCount, seen.tracks.map(t => [t.track, t.role, t.bars, t.gain, t.effects])],
  [8, ['verse 1-4', 'chorus 5-8'], 1, [[1, 'drums', '1-2, 6', Math.round(song.tracks[0].vol * 100), undefined], [2, 'bass', '1', 50, 'verb 20']]]);
const huge = { ...song, tracks: Array.from({ length: 80 }, () => song.tracks[1]) };
assert.ok(JSON.stringify(assistantSnapshot(huge)).length <= 2650 && assistantSnapshot(huge).omittedTracks > 0, 'a long song still fits');

// The same for effects.
const wished = text => effectActions(song, readWish(text)[0]);
assert.deepEqual(wished('додай реверб на бас'), [{ op: 'fx', track: 2, effect: 'verb', value: 25, on: true }]);
assert.deepEqual(wished('зроби менше ревербу на басі'), [{ op: 'fx', track: 2, effect: 'verb', value: 5, on: true }]);
assert.deepEqual(wished('прибери реверб'), [{ op: 'fx', track: 2, effect: 'verb', value: 20, on: false }]);
assert.deepEqual([wished('прибери дилей з баса'), wished('додай реверб на мелодію')], [[], []], 'nothing to change, no such track');
assert.deepEqual(wished('додай компресор').map(a => a.track), ['master']);
// Levels by the rules are ordinary commands and never touch a locked track.
const { parse } = createProjectCommands(uk => uk);
for (const actions of [balanceActions(song), levelActions(song, { up: true, roles: ['bass'] }), wished('додай реверб на бас')]) {
  assert.ok(actions.length && actions.every(a => a.track !== 3));
  assert.deepEqual(parse(actions), actions);
}
assert.deepEqual(levelActions(song, { up: false, roles: ['bass'] }), [{ op: 'mix', track: 2, field: 'gain', value: 41 }]);
assert.deepEqual(levelActions(song, { up: false, roles: ['bass'] }, 5, 6), [{ op: 'automation', track: 2, bar: 5, value: 82 }], 'the chosen bars change their section only');
assert.deepEqual(levelActions(song, { up: true, roles: [] })[0].track, 'master');
assert.deepEqual([levelActions(song, { up: true, roles: [], track: 3 }), levelActions(song, { up: true, roles: ['lead'] })], [[], []], 'locked or missing');
console.log('PASS wishes in plain words, facts, the snapshot for the chat, balance and levels by the rules');
