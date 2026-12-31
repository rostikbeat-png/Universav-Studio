// Models know the music but slip in the form: "110" instead of 110, a note one step too long, the same edit twice.
// A small slip must not cost the whole answer. Every plan from here still goes through the strict check of its task,
// and the user sees it before anything changes. Fields that nobody asked for stay, so that check refuses them.
import { originalFocus, originalGenres, blueprintSchema } from '../src/mix-plan.mjs';
import { partContext, partFeels, partLoop } from '../src/core/part-options.ts';
import type { PartNote, PartOption, PartRequest } from '../src/core/part-options.ts';
import { beatBridgesOf, beatFill, beatKinds, beatLoop, beatPitches, beatSteps } from '../src/core/beat.ts';
import type { BeatRequest } from '../src/core/beat.ts';
import { beatSounds, beatTone } from '../src/core/beat-sounds.ts';
import type { BeatTone } from '../src/core/beat-sounds.ts';
import type { Project } from '../src/core/project.d.ts';

type Fields = Record<string, unknown>;
export const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
export const numeric = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v :
    typeof v === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(v) ? Number(v) : undefined;
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function repairMix(plan: unknown, project: Project): unknown {
  if (!record(plan) || !Array.isArray(plan.edits)) return plan;
  const edits = new Map<string, {index: number; action: string; value: number | boolean}>();
  for (const e of plan.edits) {
    if (!record(e)) continue;
    const index = numeric(e.index), action = String(e.action), track = index === undefined ? undefined : project.tracks[index - 1];
    if (!track || track.lock || !['gain', 'pan', 'mute'].includes(action)) continue;
    const number = numeric(e.value);
    const value = action === 'mute' ? e.value === true || e.value === 'true' ? true : e.value === false || e.value === 'false' ? false : undefined :
      number === undefined ? undefined : clamp(Math.round(number), action === 'gain' ? 0 : -100, 100);
    // The last word about one setting counts.
    if (value !== undefined) edits.set(index + action, {index: index!, action, value});
  }
  return {...plan, edits: [...edits.values()].slice(0, 16)};
}

// What leads a part of the song: models name the instrument instead of its role.
const leading: readonly [string, RegExp][] = [['drums', /drum|beat|kick|snare/], ['bass', /bass|808/], ['percussion', /perc|shaker|hat/],
  ['atmosphere', /atmos|pad|ambien|texture|fx/], ['lead', /lead|melod|vocal|voice|flute|bell|sax|solo|hook/], ['chords', /./]];
const flats: Record<string, string> = {Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#'};

export function repairBlueprint(plan: unknown): unknown {
  if (!record(plan)) return plan;
  const part = (v: unknown) => {
    if (!record(v)) return v;
    const focus = String(v.focus).trim().toLowerCase(), energy = String(v.energy).trim().toLowerCase();
    return {...v, focus: originalFocus.find(f => f === focus) ?? leading.find(([, words]) => words.test(focus))![0],
      energy: /low|calm|soft|quiet/.test(energy) ? 'low' : /high|max|intens|peak/.test(energy) ? 'high' : 'medium'};
  };
  const key = String(plan.key).trim(), mode = String(plan.mode).trim().toLowerCase();
  const tempo = numeric(plan.tempo), length = numeric(plan.bars), genre = String(plan.genre).trim().toLowerCase();
  const {minimum, maximum} = blueprintSchema.properties.tempo, lengths: number[] = blueprintSchema.properties.bars.enum;
  return {...plan,
    ...(originalGenres.includes(genre) ? {genre} : {}),
    ...(Object.hasOwn(flats, key) ? {key: flats[key]} : {}), ...(mode === 'minor' || mode === 'major' ? {mode} : {}),
    ...Object.fromEntries(['intro', 'main', 'outro'].filter(k => k in plan).map(k => [k, part(plan[k])])),
    ...(tempo === undefined ? {} : {tempo: clamp(Math.round(tempo), minimum, maximum)}),
    ...(length === undefined ? {} : {bars: lengths.reduce((a, b) => Math.abs(b - length) < Math.abs(a - length) ? b : a)})};
}

// Drum sounds of General MIDI that the kits do not have, and their nearest neighbours.
const drumLike: Record<number, number[]> = {35: [36], 36: [39], 37: [38, 39], 38: [39], 39: [38], 40: [38, 39], 44: [42], 46: [42], 49: [46], 51: [42],
  53: [42], 54: [42], 55: [46], 57: [49, 46], 59: [42], 69: [42], 70: [42], 82: [42]};

function repairNotes(written: unknown[], steps: number, {drums, range}: {drums?: readonly number[]; range?: readonly number[]}): PartNote[] {
  function pitchOf(n: number) {
    if (drums) return [n, ...(drumLike[n] ?? [])].find(k => drums.includes(k));
    // The same note in the nearest octave that the part may use.
    const [lowest, highest] = range!;
    while (n < lowest) n += 12;
    while (n > highest) n -= 12;
    return n < lowest ? undefined : n;
  }
  const notes = new Map<string, PartNote>();
  for (const note of written) {
    const [start, key, length, velocity] = (Array.isArray(note) && note.length === 4 ? note : []).map(v => {
      const n = numeric(v);
      return n === undefined ? NaN : Math.round(n);
    });
    if (!(start >= 0 && start < steps && key >= 0 && key <= 127) || Number.isNaN(length) || Number.isNaN(velocity)) continue;
    const pitch = pitchOf(key), place = start + ':' + pitch, loud = clamp(velocity, 1, 127);
    // The same key twice at one moment is one louder note.
    if (pitch !== undefined && !((notes.get(place)?.[3] ?? 0) >= loud))
      notes.set(place, [start, pitch, clamp(length, 1, steps - start), loud]);
  }
  return [...notes.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 96);
}

export function repairParts(plan: unknown, project: Project, request: PartRequest): unknown {
  if (!record(plan) || !Array.isArray(plan.options)) return plan;
  const {lowestPitch, highestPitch, drumPitches} = partContext(project, request) as {lowestPitch?: number; highestPitch?: number; drumPitches?: number[]};
  const options: PartOption[] = [], seen = new Set<string>();
  for (const option of plan.options) {
    if (!record(option) || !Array.isArray(option.notes)) continue;
    const list = repairNotes(option.notes, partLoop(request) * 16, {drums: drumPitches, range: [lowestPitch!, highestPitch!]});
    const melody = list.map(([start, pitch]) => start + ':' + pitch).join();
    if (!list.length || seen.has(melody) || options.length === 3) continue;
    seen.add(melody);
    options.push({...option, notes: list, feel: partFeels.find(f => f === option.feel) ?? partFeels.find(f => !options.some(o => o.feel === f))!});
  }
  return {...plan, options};
}

// A sound that the studio does not have becomes the usual one of the genre, the numbers go into their limits.
function repairTone(tone: unknown, role: keyof typeof beatSounds, genre: string): BeatTone {
  const usual = beatTone(role, genre), given = record(tone) ? tone : {};
  const name = typeof given.sound === 'string' ? given.sound.trim().toLowerCase() : '';
  const amount = (key: Exclude<keyof BeatTone, 'sound'>) => {
    const n = numeric(given[key]);
    return n === undefined ? usual[key] : clamp(Math.round(n), 0, 100);
  };
  return {sound: Object.hasOwn(beatSounds[role], name) ? name : usual.sound,
    bright: amount('bright'), drive: amount('drive'), echo: amount('echo'), space: amount('space'), swing: amount('swing')};
}

// The bar before a new section. Silence there is a choice, but a forgotten bar and drums that stop are slips: then the verse goes on.
function repairFill(written: unknown, verse: PartNote[], role: keyof typeof beatSounds): PartNote[] {
  const from = beatLoop - beatFill, given = Array.isArray(written) ? repairNotes(written, beatLoop, beatPitches(role)) : [];
  if (Array.isArray(written) && !written.length && role !== 'drums') return [];
  // Some models count this bar as the fourth one.
  const own = given.length && given[0][0] >= from ? given.map(([start, ...rest]) => [start - from, ...rest]) : given;
  const going = verse.filter(([start, , length]) => start + length > from).map(([start, pitch, length, velocity]) =>
    [Math.max(0, start - from), pitch, start + length - Math.max(start, from), velocity]);
  const bar = repairNotes(own, beatFill, beatPitches(role));
  return (bar.length ? bar : repairNotes(going, beatFill, beatPitches(role))).slice(0, 32);
}

export function repairBeat(plan: unknown, request: BeatRequest): unknown {
  if (!record(plan) || !Array.isArray(plan.parts)) return plan;
  // The right order, and a part that nobody asked for goes.
  const parts = beatSteps[request.step].flatMap(role => {
    const part = (plan.parts as unknown[]).find(p => record(p) && p.role === role) as Fields | undefined;
    if (!part) return [];
    const sections = beatKinds.filter(kind => Array.isArray(part.sections) && part.sections.includes(kind));
    const phrase = (notes: unknown) => Array.isArray(notes) ? repairNotes(notes, beatLoop, beatPitches(role)) : [];
    const first = phrase(part.verse), second = phrase(part.hook);
    // An instrument with one phrase plays it everywhere.
    const verse = first.length ? first : second, hook = second.length ? second : first;
    return [{...part, tone: repairTone(part.tone, role, request.plan.genre), sections: sections.length ? sections : [...beatKinds], verse, hook,
      fill: repairFill(part.fill, verse, role), bridge: beatBridgesOf(role).find(b => b === part.bridge) ?? 'verse'}];
  });
  return {...plan, parts};
}
