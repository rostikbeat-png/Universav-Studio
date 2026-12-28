import assert from 'node:assert/strict';
import { createProjectCommands } from '../src/core/project-commands.ts';
import { projectChanges } from '../src/core/project-report.ts';

// Text commands and note, clip, tempo and key edits without the editor. Preview, undo and the
// mixer commands are checked through the public actions in producer-actions.mjs.
const uk = createProjectCommands(text => text), en = createProjectCommands((_, text) => text);
const { parse, settings, clip, editNotes, batchNotes, arrangeBlank, section, dropout, fade, rename } = en;

// The same command in both languages.
for (const [a, b, wanted] of [
  ['set tempo to 128 bpm', 'встанови темп на 128', { op: 'tempo', value: 128 }],
  ['key F# minor', 'тональність F# мінор', { op: 'key', key: 'F#', mode: 'minor' }],
  ['swing 12.5%', 'свінг 12.5', { op: 'swing', value: 12.5 }],
  ['add track sample Keys', 'додай доріжку семплер Keys', { op: 'track', inst: 'sample', name: 'Keys' }],
  ['clip 4 copy 1 to 5', 'кліп 4 копіюй 1 у 5', { op: 'clip', action: 'copy', track: 4, bar: 1, to: 5 }],
  ['track 2 transpose by -3 bars 1-4', '2 транспонуй на -3 такти 1–4', { op: 'transpose', track: 2, from: 1, to: 4, semitones: -3 }],
  ['4 quantize 2 bar 3', '4 квантизуй 2 такти 3', { op: 'quantize', track: 4, from: 3, to: 3, grid: 2 }],
  ['master volume 75', 'майстер гучність 75', { op: 'mix', track: 'master', field: 'gain', value: 75 }],
  ['3 unsolo', '3 unsolo', { op: 'mix', track: 3, field: 'solo', value: false }],
  ['5 variation octave', '5 варіація октава', { op: 'variation', track: 5, kind: 'octave' }],
  ['1 fx limiter 90 off', '1 ефект лімітер 90 вимк', { op: 'fx', track: 1, effect: 'limit', value: 90, on: false }],
  ['2 automation 5 80', '2 автоматизація 5 80', { op: 'automation', track: 2, bar: 5, value: 80 }],
  ['section 2 move to 4', 'секція 2 перенеси на 4', { op: 'section', section: 2, action: 'move', to: 4 }],
  ['move section 2 to 4', 'перенеси секцію 2 на 4', { op: 'section', section: 2, action: 'move', to: 4 }],
  ['section 2 copy to 5 humanize', 'секція 2 копіюй на 5 гуманізація', { op: 'section', section: 2, action: 'copy', to: 5, variation: 'humanize' }],
  ['duplicate section 2', 'дублюй секцію 2', { op: 'section', section: 2, action: 'copy', to: 3, variation: 'none' }],
  ['remove section 3', 'секція 3 видали', { op: 'section', section: 3, action: 'remove' }],
  ['section 1 resize 8', 'секція 1 довжина 8', { op: 'section', section: 1, action: 'resize', bars: 8 }],
  ['section 2 kind chorus', 'секція 2 тип приспів', { op: 'section', section: 2, action: 'kind', kind: 'chorus' }],
  ['section 2 rename «Мій»', 'секція 2 назва Мій', { op: 'section', section: 2, action: 'title', title: 'Мій' }],
  ['add section bridge 8 at 3', 'додай секцію бридж 8 на 3', { op: 'section', action: 'insert', kind: 'bridge', bars: 8, to: 3 }],
  ['insert section outro 4 bars', 'встав секцію фінал 4 такти', { op: 'section', action: 'insert', kind: 'outro', bars: 4 }],
  ['1 drop out bars 5-8', '1 вимкни такти 5-8', { op: 'dropout', track: 1, action: 'drop', from: 5, to: 8 }],
  ['1 bring back', '1 поверни', { op: 'dropout', track: 1, action: 'restore' }],
  ['3 instrument piano', '3 інструмент піаніно', { op: 'sound', track: 3, sound: 'piano' }],
  ['1 kit 2', '1 набір 2', { op: 'kit', track: 1, kit: 2 }],
  ['7 fade in 1.5 bar 5', '7 поява 1.5 такт 5', { op: 'fade', track: 7, bar: 5, side: 'in', seconds: 1.5 }],
  ['7 fade out 2 bar 5', '7 згасання 2 такт 5', { op: 'fade', track: 7, bar: 5, side: 'out', seconds: 2 }],
  ['rename project "Night bars 5"', 'назви проєкт Night bars 5', { op: 'rename', track: 'project', name: 'Night bars 5' }],
  ['rename track 3 Warm keys', '3 назва Warm keys', { op: 'rename', track: 3, name: 'Warm keys' }],
]) for (const line of [a, b]) assert.deepEqual(parse(line), [wanted], line);
assert.deepEqual(parse('tempo 90; swing 5\nkey C major').map(c => c.op), ['tempo', 'swing', 'key']);

// Unknown words, fields and operations are refused, each language has its own message.
for (const bad of ['', 'hello', '4 gain 50 bars 1-2', '4 mute bar 1', 'tempo 90;'.repeat(17), 'x'.repeat(1601), [], null, 7,
  { op: 'tempo', value: 90, extra: 1 }, { op: 'toString' }, { op: '__proto__' }, [{ op: 'tempo', value: 90 }, 'tempo 90']])
  assert.throws(() => parse(bad), Error, JSON.stringify(bad));
// Words of the language itself are not commands: "constructor" once gave a technical error.
for (const word of ['constructor', '__proto__', 'toString', 'valueOf']) {
  assert.equal(parse('add track ' + word)[0].inst, undefined);
  assert.equal(parse('1 fx ' + word + ' 20')[0].effect, undefined);
  assert.equal(parse('3 instrument ' + word)[0].sound, undefined);
}
assert.throws(() => uk.parse('hello'), /Невідома команда/);
assert.throws(() => parse('hello'), /Unknown command/);
assert.throws(() => parse({ op: 'notes', track: 1 }), /Unknown command/, 'only a file may send notes');
assert.equal(parse({ op: 'notes', track: 1 }, true)[0].op, 'notes');
const input = { op: 'tempo', value: 90 };
assert.notEqual(parse(input)[0], input, 'the caller cannot change a parsed command');

const note = (s, n = 60, d = 1, extra = {}) => ({ s, n, d, v: .5, ...extra });
const song = (notes = [], more = {}) => ({ bpm: 120, key: 0, mode: 'major', swing: 0, lyrics: {},
  sections: [{ id: 'v', start: 0, bars: 4 }, { id: 'h', start: 4, bars: 4 }],
  tracks: [{ name: 'Lead', inst: 'synth', notes, takes: [], auto: {}, ...more }] });
const lane = x => x.tracks[0];

// Free audio keeps its length in seconds, audio bound to the tempo keeps its length in steps.
const audio = song([note(0, 60, 16), note(32, 60, 16, { sync: true })], { inst: 'audio' });
settings(audio, { op: 'tempo', value: 60 });
assert.deepEqual([audio.bpm, ...lane(audio).notes.map(n => n.d)], [60, 8, 16]);
const melody = song([note(0, 60), note(4, 64)]);
settings(melody, { op: 'key', key: 'Bb', mode: 'minor' });
assert.deepEqual([melody.key, melody.mode, ...lane(melody).notes.map(n => n.n)], [10, 'minor', 58, 61]);
for (const value of [39, 241, '90', NaN, undefined]) assert.throws(() => settings(song(), { op: 'tempo', value }), /40–240/);
assert.throws(() => settings(song([note(0)], { lock: true }), { op: 'key', key: 'D', mode: 'major' }), /locked notes/);

// Clips: a cut keeps the sound, a copy and a move need a free place inside one section.
const cut = song([note(0, 60, 32, { src: 'a', from: 1, to: 5 })], { inst: 'audio' });
clip(cut, { op: 'clip', action: 'split', track: 1, bar: 1, to: 2 });
assert.deepEqual(lane(cut).notes.map(n => [n.s, n.d, n.from, n.to]), [[0, 16, 1, 3], [16, 16, 3, 5]]);
const back = song([note(0, 60, 32, { src: 'a', from: 1, to: 5, rev: true })], { inst: 'audio' });
clip(back, { op: 'clip', action: 'split', track: 1, bar: 2, to: 2 });
assert.deepEqual(lane(back).notes.map(n => [n.s, n.from, n.to]), [[0, 3, 5], [16, 1, 3]]);
const midi = song([note(0), note(17, 62)], { regions: [{ start: 0, bars: 2 }] });
clip(midi, { op: 'clip', action: 'copy', track: 1, bar: 1, to: 5 });
assert.deepEqual([lane(midi).notes.map(n => n.s), lane(midi).regions], [[0, 17, 64, 81], [{ start: 0, bars: 2 }, { start: 4, bars: 2 }]]);
clip(midi, { op: 'clip', action: 'move', track: 1, bar: 5, to: 7 });
assert.deepEqual(lane(midi).notes.map(n => n.s), [0, 17, 96, 113]);
clip(midi, { op: 'clip', action: 'split', track: 1, bar: 1, to: 2 });
assert.deepEqual(lane(midi).regions, [{ start: 6, bars: 2 }, { start: 0, bars: 1 }, { start: 1, bars: 1 }]);
for (const [to, message] of [[7, /occupies/], [8, /different free location|occupies/], [9, /valid bars/]])
  assert.throws(() => clip(midi, { op: 'clip', action: 'copy', track: 1, bar: 1, to }), message);
assert.throws(() => clip(song([note(0), note(16)]), { op: 'clip', action: 'move', track: 1, bar: 1, to: 4 }), /one section/);

// Note edits stay in the bars, keep the lengths and never make two equal notes overlap.
const grid = song([note(.4), note(3.6, 62), note(40, 64)]);
editNotes(grid, { op: 'quantize', track: 1, grid: 2, from: 1, to: 1 });
assert.deepEqual(lane(grid).notes.map(n => n.s), [0, 4, 40]);
assert.throws(() => editNotes(song([note(.1), note(1.2)]), { op: 'quantize', track: 1, grid: 4 }), /same-pitch overlap/);
assert.throws(() => editNotes(song([note(0, 120)]), { op: 'transpose', track: 1, semitones: 12 }), /0–127/);
const human = song([note(1), note(2, 62), note(3, 64)]);
editNotes(human, { op: 'variation', track: 1, kind: 'humanize' });
assert.ok(lane(human).notes.every((n, i) => n.s !== i + 1 && Math.abs(n.s - i - 1) <= .081 && Math.abs(n.v / .5 - 1) <= .041));

const batch = song([note(0), note(20)]);
batchNotes(batch, { op: 'notes', track: 1, from: 2, to: 2, mode: 'replace', notes: [note(24, 65), note(16, 64)] });
assert.deepEqual(lane(batch).notes.map(n => [n.s, n.n]), [[0, 60], [16, 64], [24, 65]]);
for (const wrong of [note(0), note(16, 128), note(16, 60, 99), { ...note(16), src: 'a' }, null])
  assert.throws(() => batchNotes(batch, { op: 'notes', track: 1, from: 2, to: 2, mode: 'append', notes: [wrong] }), /Invalid note/);

const empty = song();
arrangeBlank(empty, { op: 'arrangement', sections: [{ id: 'i', bars: 2 }, { id: 'd', bars: 6 }] });
assert.deepEqual(empty.sections, [{ id: 'i', start: 0, bars: 2 }, { id: 'd', start: 2, bars: 6 }]);
assert.throws(() => arrangeBlank(song([note(0)]), { op: 'arrangement', sections: [{ id: 'i', bars: 2 }] }), /empty project/);
assert.throws(() => arrangeBlank(empty, { op: 'arrangement', sections: [{ id: 'x', bars: 2 }] }), /id i\/v\/h/);

// A song with three sections, notes, takes, an audio clip over all bars, saved clips, volume and lyrics.
const band = () => ({ ...song(), sections: [{ id: 'i', start: 0, bars: 2 }, { id: 'v', start: 2, bars: 4 }, { id: 'h', start: 6, bars: 2, title: 'Hook' }],
  lyrics: { 2: 'words' }, tracks: [
    { name: 'Lead', inst: 'synth', notes: [note(0), note(33, 62), note(90, 64, 20), note(100, 65)], takes: [], auto: { 0: .5, 6: .9 }, regions: [{ start: 0, bars: 2 }, { start: 2, bars: 4 }, { start: 6, bars: 2 }] },
    { name: 'Vocal', inst: 'audio', notes: [note(0, 60, 128, { src: 'a' })], takes: [note(40, 60, 8, { src: 'b' })], auto: {} }] });
const cmd = (x, line) => section(x, parse(line)[0]);
const starts = x => x.tracks[0].notes.map(n => n.s);
const contiguous = x => x.sections.reduce((at, z) => { assert.equal(z.start, at); return at + z.bars; }, 0);

const moved = band();
assert.match(cmd(moved, 'section 3 move to 1').detail, /cut at the edges: 1/);
assert.deepEqual(moved.sections.map(z => [z.id, z.start, z.bars]), [['h', 0, 2], ['i', 2, 2], ['v', 4, 4]]);
assert.deepEqual(starts(moved), [32, 65, 122, 4]);
assert.equal(moved.tracks[0].notes[2].d, 6, 'a held note ends with the song');
assert.deepEqual([moved.tracks[0].auto, moved.lyrics], [{ 0: .9, 2: .5 }, { 4: 'words' }]);
assert.deepEqual(moved.tracks[0].regions.map(r => r.start), [2, 4, 0]);
assert.deepEqual(moved.tracks[1].notes.map(n => [n.s, n.d, n.from ?? 0, n.to]), [[32, 96, 0, 12], [0, 32, 12, undefined]], 'the recording is cut and moves with its bars');
assert.equal(moved.tracks[1].takes[0].s, 72);
assert.ok(!('regions' in moved.tracks[1]), 'an old project gets no new fields');

const copied = band();
cmd(copied, 'section 1 copy to 3');
assert.deepEqual(copied.sections.map(z => [z.id, z.start]), [['i', 0], ['v', 2], ['i', 6], ['h', 8]]);
assert.deepEqual([copied.tracks[0].auto, copied.tracks[0].notes.filter(n => n.s === 96).length], [{ 0: .5, 6: .5, 8: .9 }, 1]);
assert.equal(copied.tracks[1].notes.filter(n => n.s === 96)[0].d, 32, 'only the part of the recording in the section');

const removed = band(), report = cmd(removed, 'section 2 remove');
assert.match(report.detail, /To be deleted: 1 · Lead — notes: 2; 2 · Vocal — audio clips: 1, takes: 1\. The lyrics/);
assert.deepEqual([removed.sections.map(z => z.start), starts(removed), removed.lyrics, removed.tracks[0].auto], [[0, 2], [0, 36], {}, { 0: .5, 2: .9 }]);
assert.deepEqual(removed.tracks[1].notes.map(n => [n.s, n.d]), [[0, 32], [32, 32]]);
const bare = { ...song([note(100)]) };
assert.match(cmd(bare, 'section 1 remove').detail, /nothing is deleted/);
assert.throws(() => cmd(bare, 'section 1 remove'), /last section/);

const shorter = band();
assert.match(cmd(shorter, 'section 2 resize 2').detail, /1 · Lead — notes: 1; 2 · Vocal — audio clips: 1\./);
assert.deepEqual([shorter.sections[1].bars, starts(shorter), shorter.tracks[0].regions], [2, [0, 33, 68], [{ start: 0, bars: 2 }, { start: 2, bars: 2 }, { start: 4, bars: 2 }]]);
assert.equal(shorter.lyrics[2], 'words');
const longerSong = band();
assert.match(cmd(longerSong, 'section 2 resize 6').detail, /new bars are empty/);
assert.deepEqual([longerSong.sections.map(z => z.bars), starts(longerSong), longerSong.tracks[0].auto], [[2, 6, 2], [0, 33, 90, 132], { 0: .5, 8: .9 }]);
const held = band();
held.tracks[0].notes = [note(20, 60, 100)];
cmd(held, 'section 2 remove');
assert.equal(held.tracks[0].notes[0].d, 36, 'a note held over the section loses only the deleted bars');

const inserted = band();
cmd(inserted, 'insert section bridge 4 at 2');
assert.deepEqual([inserted.sections.map(z => z.id), starts(inserted)], [['i', 'b', 'v', 'h'], [0, 97, 154, 164]]);
cmd(inserted, 'section 4 rename Big one');
cmd(inserted, 'section 1 kind drop');
assert.deepEqual([inserted.sections[3].title, inserted.sections[0].id], ['Big one', 'd']);

// The copy is varied where that is possible, the original never changes.
const varied = band(), dense = [note(0, 40, 1), note(1, 40, 1), note(2, 40, 1)];
varied.tracks.push({ name: 'Hat', inst: 'drum', notes: dense, takes: [], auto: {} });
const text = cmd(varied, 'section 1 copy to 2 humanize').detail;
assert.match(text, /humanize: 1 tracks\. Without variation: 3 · Hat/);
assert.deepEqual(varied.tracks[0].notes[0], note(0));
assert.notDeepEqual(varied.tracks[0].notes.at(-1), note(32));
assert.deepEqual(varied.tracks[2].notes.slice(-3).map(n => n.s), [32, 33, 34]);

for (const [line, message] of [['section 1 kind constructor', /Section kind/], ['section 9 remove', /Section: 1–3/], ['section 1 move to 4', /position: 1–3/], ['section 1 copy to 5', /position: 1–4/],
  ['section 1 resize 600', /1–512/], ['section 1 resize 510', /at most 512/], ['add section verse 509', /at most 512/], ['section 1 rename ' + 'x'.repeat(51), /1–50/]])
  assert.throws(() => cmd(band(), line), message, line);
for (const hostile of [{ action: 'remove', section: 1, to: 2 }, { action: 'constructor', section: 1 }, { action: 'move', section: 1.5, to: 2 },
  { action: 'copy', section: 1, to: 2, variation: 'delete' }, { action: 'title', section: 1, title: 'a\u0000b' }, { action: 'title', section: 1, title: {} }])
  assert.throws(() => section(band(), { op: 'section', ...hostile }), Error, JSON.stringify(hostile));

// A locked track stops only the changes that would alter it.
const fixed = band();
fixed.tracks[0].lock = true;
for (const line of ['section 1 move to 2', 'section 2 remove', 'section 1 copy', 'section 1 resize 3']) assert.throws(() => cmd(structuredClone(fixed), line), /locked track: 1 · Lead/, line);
assert.throws(() => uk.section(structuredClone(fixed), parse('section 2 remove')[0]), /заблоковану доріжку: 1 · Lead/);
cmd(fixed, 'add section outro 4');
cmd(fixed, 'section 1 kind verse');
const looped = band();
looped.tracks[1].notes[0].sync = true;
assert.throws(() => cmd(looped, 'section 2 remove'), /source bounds/);

// Any number of moves keeps every event, and a move back restores the order.
let seed = 7;
const random = n => (seed = seed * 16807 % 2147483647) % n;
for (let round = 0; round < 200; round++) {
  const x = band();
  x.tracks[0].notes = Array.from({ length: 30 }, (_, i) => note(random(128), 30 + i));
  const count = x.tracks[0].notes.length, seconds = () => x.tracks[1].notes.reduce((n, a) => n + a.d, 0);
  for (let k = 0; k < 5; k++) {
    const from = random(3) + 1, to = random(3) + 1;
    cmd(x, `section ${from} move to ${to}`);
    contiguous(x);
    assert.deepEqual([x.tracks[0].notes.length, seconds()], [count, 128]);
  }
}

// Silence keeps the notes, and the second command brings back exactly the old song.
const quiet = band(), full = structuredClone(quiet);
assert.match(dropout(quiet, parse('1 drop out bars 3-6')[0]).detail, /2 notes; nothing is deleted/);
assert.deepEqual(quiet.tracks[0].notes.map(n => !!n.muted), [false, true, true, false]);
dropout(quiet, parse('1 bring back bars 3-6')[0]);
assert.deepEqual(quiet, full);
assert.match(dropout(quiet, parse('2 drop out bars 3-6')[0]).detail, /cut at the edges: 2/);
assert.deepEqual(quiet.tracks[1].notes.map(n => [n.s, n.d, !!n.muted]), [[0, 32, false], [32, 64, true], [96, 32, false]]);
assert.throws(() => dropout(quiet, parse('1 drop out')[0]), /bar range/);
assert.throws(() => dropout(fixed, parse('1 drop out bar 1')[0]), /Locked track/);

const faded = band();
assert.match(fade(faded, parse('2 fade in 9 bar 1')[0]).detail, /at most 8\.0 s/);
fade(faded, parse('2 fade out 0.5 bar 8')[0]);
assert.deepEqual([faded.tracks[1].notes[0].fadeIn, faded.tracks[1].notes[0].fadeOut], [9, .5]);
assert.throws(() => fade(faded, parse('1 fade in 1 bar 1')[0]), /audio clips only/);
for (const seconds of [-1, 31, NaN, '2']) assert.throws(() => fade(faded, { op: 'fade', track: 2, bar: 1, side: 'in', seconds }), /0–30/);

const named = band();
named.name = 'Old';
rename(named, parse('rename project <b>Night</b>')[0]);
rename(named, parse('1 rename Warm')[0]);
assert.deepEqual([named.name, named.tracks[0].name], ['<b>Night</b>', 'Warm']);
for (const name of ['', '  ', 'x'.repeat(61), 'a\nb', 5]) assert.throws(() => rename(named, { op: 'rename', track: 1, name }), /1–60/);

// The report says what is different in the project, not what was asked.
const names = { t: (_, text) => text, section: en.sectionName, sound: lane => lane.inst };
const whole = () => { const x = band(); x.name = 'Song'; x.master = { vol: 1, rack: [] }; x.tracks.forEach(t => Object.assign(t, { vol: 1, pan: 0, rack: [], map: {} })); return x; };
const a = whole(), b = whole();
assert.deepEqual(projectChanges(a, b, names), []);
b.name = 'New'; b.bpm = 90; b.tracks[0].vol = .7;
b.tracks[0].notes.pop(); b.tracks[0].notes[0].s = 1; b.tracks[0].notes[1].muted = true;
b.tracks.push({ ...structuredClone(b.tracks[0]), name: 'Extra' });
assert.deepEqual(projectChanges(a, b, names).map(c => `${c.title}: ${c.before} → ${c.after} ${c.detail}`.trim()), [
  'Project name: Song → New', 'Tempo: 120 BPM → 90 BPM', '1 · Lead · Notes: 4 → 3 deleted: 1, changed or moved: 1',
  '1 · Lead · Silent: 0 → 1 Notes', '1 · Lead · Gain: 100% → 70%', '3 · Extra: — → New track synth · Notes: 3']);
const c = whole();
cmd(c, 'section 3 move to 1');
assert.equal(projectChanges(a, c, names)[0].detail, 'Hook 2 · Intro 2 · Verse 4');

console.log('PASS sections, silent bars, fades, names and the report: notes, recordings, takes, clips, volume and lyrics, locked tracks and old projects');
console.log('PASS commands in two languages, refused input, tempo, key, clips, note edits and an empty arrangement');
