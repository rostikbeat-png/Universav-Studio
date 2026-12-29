import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyBeatSounds, beatSounds, beatTone, beatToneSchema } from '../src/core/beat-sounds.ts';
import { applyBeat, beatContext, beatKinds, beatSchema, beatSteps, planSections, validateBeat, validateBeatRequest } from '../src/core/beat.ts';
import { partRoles } from '../src/core/part-options.ts';
import { repairBeat } from '../server/plan-repair.ts';
import { beatInstructions } from '../server/beat-protocol.ts';
import { blueprintSchema, originalFocus } from '../src/mix-plan.mjs';

// The model writes a whole beat: the shape of a request and an answer, the data for the model, the finished song.
const plan = { genre: 'dark trap', tempo: 140, key: 'A', mode: 'minor', bars: 32,
  intro: { energy: 'low', focus: 'atmosphere' }, main: { energy: 'high', focus: 'bass' }, outro: { energy: 'medium', focus: 'lead' } };
const part = (role, extra = {}) => {
  const n = { drums: 36, percussion: 42, bass: 33, chords: 57, lead: 72, atmosphere: 60 }[role];
  return { role, tone: beatTone(role, 'drill'), sections: ['verse', 'hook'], verse: [[0, n, 4, 100]], hook: [[0, n, 4, 120], [32, n, 32, 90]], fill: [[0, n, 2, 100], [12, n, 2, 110]], bridge: 'verse', ...extra };
};
const request = (step, written = [], extra = {}) => ({ plan, step, written, facts: '', ...extra });
const all = beatSteps.flat().map(role => part(role));

assert.deepEqual([...beatSteps.flat()].sort(), [...partRoles].sort(), 'every part once');
assert.deepEqual(partRoles, originalFocus);
const strict = s => {
  if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(strict); }
  if (s.type === 'array') strict(s.items);
};
strict(beatSchema);

// The phrases have four bars, so every section of every plan must hold a whole number of them.
for (const genre of blueprintSchema.properties.genre.enum) for (const bars of blueprintSchema.properties.bars.enum) {
  const list = planSections({ genre, bars });
  assert.ok(list.every((z, i) => z.bars % 4 === 0 && z.start === (i ? list[i - 1].start + list[i - 1].bars : 0)), genre + bars);
  assert.equal(list.at(-1).start + list.at(-1).bars, bars);
}

validateBeatRequest(request(0));
validateBeatRequest(request(2, all.slice(0, 4)));
validateBeatRequest(request(0, all.slice(2)));
for (const bad of [null, {}, request(3), request(-1), request('0'), request(0, all.slice(0, 1)), request(1, [all[0], all[0]]),
  request(1, [part('drums', { verse: [] })]), request(1, [part('drums', { verse: [[0, 35, 1, 90]] })]), request(1, [part('drums', { sections: [] })]),
  request(1, [part('drums', { sections: ['drop'] })]), request(1, [part('drums', { tone: undefined })]), request(1, [part('drums', { fill: undefined })]), request(1, [part('drums', { bridge: 'up' })]), request(2, [part('bass', { bridge: 'halftime' })]), request(1, [part('drums', { bridge: 'x' })]), request(1, [part('drums', { fill: [[16, 36, 1, 90]] })]),
  request(1, [part('drums', { fill: [[15, 36, 2, 90]] })]), request(1, [part('drums', { fill: Array.from({ length: 33 }, (_, i) => [i % 16, i < 16 ? 36 : i < 32 ? 38 : 42, 1, 90]) })]), request(1, [part('drums', { tone: beatTone('chords', 'drill') })]),
  request(1, [part('drums', { tone: { ...beatTone('drums', 'drill'), echo: 101 } })]), request(1, [part('drums', { tone: { ...beatTone('drums', 'drill'), file: 'x' } })]), request(1, [{ ...part('drums'), name: 'x' }]), request(0, [], { project: 1 }),
  request(0, [], { facts: 'x'.repeat(701) }), request(0, [], { facts: 'a\nb' }), request(0, [], { facts: null }), request(0, [], { plan: { ...plan, tempo: 20 } }), request(0, [], { plan: { ...plan, note: 'x' } }), request(2, [part('bass', { hook: [[60, 33, 8, 90]] })])])
  assert.throws(() => validateBeatRequest(bad), JSON.stringify(bad)?.slice(0, 120));

const second = request(1, all.slice(0, 2)), good = { parts: [part('bass'), part('chords')] };
assert.equal(validateBeat(good, second), good);
for (const bad of [null, { parts: [] }, { parts: good.parts.slice(0, 1) }, { parts: [...good.parts].reverse() }, { ...good, x: 1 }, { parts: all.slice(0, 2) }])
  assert.throws(() => validateBeat(bad, second));

// Small slips of a model are repaired, a missing part is not invented.
const repaired = repairBeat({ parts: [all[4], part('chords', { sections: ['hook', 'drop', 'intro', 'intro'], verse: [] }),
  part('bass', { sections: 'all', tone: { sound: ' Reese', bright: '70', drive: 400, echo: -3, swing: 5.4 }, hook: [['0', 81, 200, 300], [64, 33, 1, 90], 'x'] })] }, second);
validateBeat(repaired, second);
assert.deepEqual(repaired.parts.map(p => [p.role, p.sections]), [['bass', [...beatKinds]], ['chords', ['intro', 'hook']]]);
assert.deepEqual([repaired.parts[0].hook, repaired.parts[1].verse], [[[0, 57, 64, 127]], part('chords').hook]);
assert.deepEqual(repaired.parts[0].tone, { sound: 'reese', bright: 70, drive: 100, echo: 0, space: 0, swing: 5 });
assert.deepEqual(repairBeat({ parts: [part('drums', { tone: { sound: 'tr-909' } }), part('percussion', { tone: 'loud' })] }, request(0)).parts.map(p => p.tone.sound), ['808', 'trap']);
assert.deepEqual(['halftime', 'up', 5].map(bridge => repairBeat({ parts: [part('drums', { bridge })] }, request(0)).parts[0].bridge), ['halftime', 'verse', 'verse']);
const fills = (role, fill, extra = {}) => repairBeat({ parts: [part(role, { fill, ...extra })] }, request(beatSteps.findIndex(s => s.includes(role)))).parts[0].fill;
assert.deepEqual(fills('bass', []), []);
assert.deepEqual(fills('bass', [[48, 33, 20, 90], ['60', 21, 2, 90]]), [[0, 33, 16, 90], [12, 21, 2, 90]], 'counted as the fourth bar');
assert.deepEqual(fills('bass', undefined, { verse: [[0, 33, 64, 90], [56, 40, 4, 80]] }), [[0, 33, 16, 90], [8, 40, 4, 80]], 'a forgotten bar goes on');
assert.deepEqual(fills('drums', [], { verse: [[0, 36, 1, 90], [52, 38, 1, 90]] }), [[4, 38, 1, 90]], 'the drums do not stop');
assert.throws(() => validateBeat(repairBeat({ parts: [part('bass')] }, second), second));
assert.throws(() => validateBeat(repairBeat({ parts: [part('bass', { verse: [], hook: [] }), part('chords')] }, second), second));

// The model hears the earlier parts, and the longest request fits in a minute of the free Groq plan.
const first = beatContext(second);
assert.deepEqual([first.write.map(w => w.role), first.written.map(w => w.role), first.scale], [['bass', 'chords'], ['drums'], 'A B C D E F G']);
assert.deepEqual(first.song.map(z => z.kind + z.bars), ['intro4', 'verse8', 'hook8', 'bridge4', 'hook4', 'outro4']);
const full = role => { const [low, step] = { drums: [36, 0], percussion: [42, 0] }[role] ?? [48, 1];
  const notes = Array.from({ length: 96 }, (_, i) => step ? [i % 64, low + Math.floor(i / 64) * 7, 1, 127] : [i % 64, i < 64 ? 42 : role === 'drums' ? 36 : 46, 1, 127]);
  return part(role, { sections: [...beatKinds], verse: notes, hook: notes }); };
const heavy = beatContext(request(2, beatSteps.slice(0, 2).flat().map(full), { facts: 'x'.repeat(700) })), size = JSON.stringify(heavy).length;
assert.ok(size < 4200 && beatInstructions.length < 5000, size + ' ' + beatInstructions.length);
assert.ok(heavy.written.every(w => w.verse.length >= 15 && w.hook.length >= 15 && w.cut > 0));

// The finished song. The seventh track is for a voice and stays as it is.
const song = () => ({ tracks: Array.from({ length: 7 }, (_, i) => ({ notes: [{ n: i, s: 0, d: 1, v: 1 }] })) });
const x = song();
applyBeat(x, plan, all);
const at = role => x.tracks[partRoles.indexOf(role)].notes;
assert.deepEqual(at('drums').map(n => n.s / 16), [4, 8, 11, 11.75, 12, 14, 16, 18, 19, 19.75, 24, 26, 27, 27.75], 'the verse twice, the hooks with their own phrase, the last bar leads on, silence elsewhere');
assert.deepEqual(at('drums').filter(n => n.s === 18 * 16).map(n => n.d), [16], 'the bar before a new section stops a long note');
assert.deepEqual(at('drums').filter(n => n.s === 14 * 16).map(n => n.d), [32], 'the same phrase before it is whole');
assert.ok(!at('lead').some(n => n.s >= 31 * 16), 'the song ends without a turn');
// The bridge of this plan has the bars 21 to 24, its last bar is the fill.
const inBridge = (role, extra) => { const y = song(); applyBeat(y, plan, [part(role, { sections: ['bridge'], fill: [], ...extra })]);
  return y.tracks[partRoles.indexOf(role)].notes.filter(n => n.s >= 320 && n.s < 384).map(n => [n.s - 320, n.n, n.d]); };
const beatOf = { verse: [[0, 36, 1, 100], [6, 36, 2, 90], [8, 38, 1, 100], [40, 38, 1, 100]] };
assert.deepEqual(inBridge('drums', { ...beatOf, bridge: 'verse' }), [[0, 36, 1], [6, 36, 2], [8, 38, 1], [40, 38, 1]]);
assert.deepEqual(inBridge('drums', { ...beatOf, bridge: 'halftime' }), [[0, 36, 2], [12, 36, 4], [16, 38, 2]]);
assert.deepEqual(inBridge('drums', { ...beatOf, bridge: 'sparse' }), [[0, 36, 1], [8, 38, 1], [40, 38, 1]]);
assert.deepEqual(inBridge('lead', { verse: [[1, 72, 4, 90]], bridge: 'sparse' }), [[1, 72, 4]], 'never empty');
assert.deepEqual(inBridge('lead', { verse: [[1, 72, 4, 90], [8, 60, 4, 90]], bridge: 'down' }), [[1, 60, 4], [8, 48, 4]]);
assert.deepEqual(inBridge('lead', { verse: [[1, 72, 4, 90], [8, 50, 4, 90]], bridge: 'down' }), [[1, 72, 4], [8, 50, 4]], 'the range of the instrument');
const long = song();
applyBeat(long, { ...plan, bars: 48 }, [part('drums', { sections: ['verse'], verse: [[0, 36, 1, 90], [48, 36, 1, 90]], fill: [[4, 38, 1, 90]] })]);
assert.deepEqual(long.tracks[0].notes.filter(n => n.s < 256).map(n => [n.s / 16, n.n]), [[4, 36], [7, 36], [8, 36], [11.25, 38], [12, 36], [15.25, 38]], 'a long section turns after eight bars and at its end');
const quiet = song();
applyBeat(quiet, plan, [part('bass', { sections: ['verse'], verse: [[0, 33, 64, 90]], fill: [] })]);
assert.deepEqual(quiet.tracks[1].notes.filter(n => n.s < 192).map(n => [n.s, n.d]), [[64, 64], [128, 48]], 'an empty bar is silence');
assert.deepEqual(at('atmosphere').slice(0, 1).map(n => n.s), [0], 'the instrument in focus plays in the intro in any case');
assert.deepEqual(at('bass').map(n => n.s / 16).includes(20), true, 'the main focus plays in the bridge too');
assert.ok(at('lead').some(n => n.s === 28 * 16));
assert.ok(at('bass')[0].v > at('chords')[0].v && at('drums').every(n => n.v > 0 && n.v <= 1));
assert.deepEqual(x.tracks[6], song().tracks[6]);
const cut = song();
applyBeat(cut, plan, [part('lead', { verse: [[0, 72, 16, 100], [8, 72, 2, 100]] })]);
assert.deepEqual(cut.tracks[3].notes.slice(0, 2).map(n => [n.s, n.d]), [[64, 8], [72, 2]], 'a repeated pitch ends the note before it');
assert.deepEqual(cut.tracks[0], song().tracks[0], 'a part that the model did not write keeps its notes');
assert.throws(() => applyBeat(song(), plan, [part('lead', { hook: [] })]));

// The names of the model are sounds of the studio library: every file exists, and only the chosen settings change.
const pack = Object.fromEntries(JSON.parse(readFileSync(new URL('../src/pack.json', import.meta.url), 'utf8')).map(e => [e.id, e]));
const tools = { kit: k => ({ 36: 'kit' + k }), fx: (id, v) => ({ id, v, on: true }), limiter: () => ({ id: 'limit', v: .92, on: true, smooth: true }) };
const tracks = () => ({ swing: 0, kit: 3, master: { vol: 1, rack: [] }, tracks: Array.from({ length: 7 }, (_, i) => ({ name: 'n' + i, notes: [{ n: 70, s: 0, d: 1, v: 1 }], soundProfile: 'trap-pad', map: { 5: 'x' }, rack: [] })) });
assert.deepEqual(Object.keys(beatSounds), [...partRoles].sort((a, b) => Object.keys(beatSounds).indexOf(a) - Object.keys(beatSounds).indexOf(b)));
for (const role of partRoles) for (const [sound, preset] of Object.entries(beatSounds[role])) {
  assert.ok(beatToneSchema.properties.sound.enum.includes(sound) && preset.uk && preset.en && preset.hint);
  for (const id of [...Object.values(preset.roots ?? {}), ...Object.values(preset.set.map ?? {}), ...(preset.set.sample ? [preset.set.sample] : [])]) assert.ok(pack[id], id);
  for (const [root, id] of Object.entries(preset.roots ?? {})) assert.equal(pack[id].n, +root, id);
  const y = tracks();
  applyBeatSounds(y, 'drill', [{ role, tone: { ...beatTone(role, 'drill'), sound, bright: 100, drive: 100 } }], tools);
  const t = y.tracks[partRoles.indexOf(role)];
  assert.ok(t.vol > 0 && t.vol < 1.35 && t.cut >= 200 && t.cut <= 18000 && t.inst === preset.set.inst && t.soundProfile === preset.set.soundProfile, role + sound);
  assert.ok(preset.set.inst !== 'sample' || pack[t.sample], sound);
}
const y = tracks();
applyBeatSounds(y, 'boom bap', [{ role: 'drums', tone: { ...beatTone('drums', 'drill'), sound: 'boombap', swing: 50 } },
  { role: 'lead', tone: { sound: 'flute', bright: 50, drive: 0, echo: 0, space: 50, swing: 90 } }], tools);
assert.deepEqual([y.swing, y.kit, y.tracks[0].map, y.tracks[3].sample, y.tracks[3].rack, y.master], [.24, 2, { 36: 'kit2' }, 'v450',
  [{ id: 'verb', v: .3, on: true }], { vol: .82, rack: [tools.limiter()] }]);
assert.deepEqual([y.tracks[6], y.tracks[3].notes, y.tracks[3].name], [tracks().tracks[6], tracks().tracks[3].notes, 'n3']);
for (const genre of blueprintSchema.properties.genre.enum) applyBeatSounds(tracks(), genre, [], tools);
console.log('PASS whole beat: strict requests and answers, repairs, context within the limit, sections, focus and repeats');
