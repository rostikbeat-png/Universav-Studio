import { bars } from './project-time.ts';
import { keys, scale } from './music-theory.ts';
import { trackRegions } from './clip-regions.ts';
import { trackRole } from '../mix-plan.mjs';

type PartSong = import('./project.d.ts').Project;
type PartTrack = import('./project.d.ts').Track;
type PartEvent = import('./project.d.ts').Note;

export const partRoles = ['drums', 'bass', 'chords', 'lead', 'atmosphere', 'percussion'] as const;
export const partFeels = ['simple', 'groovy', 'busy', 'calm', 'tense', 'bright'] as const;
// A part may cover a whole song: a phrase of up to four bars is written once and repeated.
export const partBars = 128;
export type PartRole = typeof partRoles[number];
export type PartFeel = typeof partFeels[number];
// Track and bars are one-based, `to` is inclusive.
export type PartRequest = { track: number | 'new'; role: PartRole; from: number; to: number; mode: 'add' | 'replace' };
// Start in 1/16 steps from the start of the phrase, MIDI pitch, length in 1/16 steps, velocity 1..127.
export type PartNote = [start: number, pitch: number, length: number, velocity: number];
export type PartOption = { feel: PartFeel; notes: PartNote[] };
export type PartPlan = { options: PartOption[] };

// Strict structured outputs have no tuples, so the four numbers share one range. validateParts() checks each of them.
export const partSchema = {
  type: 'object', additionalProperties: false, required: ['options'], properties: {
    options: { type: 'array', minItems: 3, maxItems: 3, items: {
      type: 'object', additionalProperties: false, required: ['feel', 'notes'], properties: {
        feel: { type: 'string', enum: partFeels },
        notes: { type: 'array', minItems: 1, maxItems: 96, items: {
          type: 'array', minItems: 4, maxItems: 4, items: { type: 'integer', minimum: 0, maximum: 127 },
        } },
      },
    } },
  },
};

export const partWindows = { bass: [21, 57], chords: [40, 86], lead: [48, 98], atmosphere: [36, 98] };
// The drum synthesizer and every kit have the first list. Percussion tracks have no kick and snare of their own.
export const partDrums = { drums: [36, 38, 39, 42, 46], percussion: [39, 42, 46] };
export const isPartDrum = (role: PartRole): role is 'drums' | 'percussion' => role === 'drums' || role === 'percussion';
// Characters of JSON. With the instructions and the answer it stays under the 8000 tokens a minute of the free Groq plan.
const partBudget = { all: 3300, track: 700 };

export function partCheck(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const partInteger = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
export const partFields = (v: unknown, names: string): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join('|') === names;

// Length of the phrase in bars. A longer range repeats the phrase and cuts the last repeat.
export const partLoop = (request: PartRequest) => Math.min(4, request.to - request.from + 1);

// A note belongs to the bars where it begins. One that began earlier and still sounds is not replaced.
const partReplaced = (n: PartEvent, request: PartRequest) =>
  !n.src && n.s >= (request.from - 1) * 16 && n.s < request.to * 16;

export function validatePartRequest(project: PartSong, request: unknown): PartRequest {
  partCheck(partFields(request, 'from|mode|role|to|track'), 'Некоректний запит на партію');
  const { track, role, from, to, mode } = request;
  partCheck(partRoles.includes(role as PartRole) && (mode === 'add' || mode === 'replace'), 'Некоректний запит на партію');
  const length = bars(project);
  partCheck(partInteger(from, 1, length) && partInteger(to, from, Math.min(length, from + partBars - 1)),
    'Виберіть від 1 до 128 тактів у межах проєкту');
  const checked = request as PartRequest;
  if (track === 'new') {
    partCheck(mode === 'add', 'Для заміни виберіть наявну доріжку');
    partCheck(project.tracks.length < 80, 'Досягнуто 80 доріжок');
    return checked;
  }
  const target = partInteger(track, 1, project.tracks.length) ? project.tracks[track - 1] : null;
  partCheck(target && !target.lock && target.inst !== 'audio' && (target.inst === 'drum') === isPartDrum(checked.role),
    'Виберіть розблоковану MIDI-доріжку, що підходить до партії');
  if (mode === 'replace')
    partCheck(target.notes.some(n => partReplaced(n, checked)), 'У вибраних тактах немає нот для заміни');
  else
    partCheck(![...target.notes, ...target.takes].some(n => n.s < to * 16 && n.s + n.d > (from - 1) * 16),
      'У вибраних тактах уже є ноти. Виберіть порожні такти або заміну');
  return checked;
}

function partPitches(project: PartSong, request: PartRequest) {
  const { role, track } = request;
  if (!isPartDrum(role)) return { range: partWindows[role] };
  const mapped = track === 'new' ? [] : Object.keys(project.tracks[track - 1].map).map(Number);
  return { drums: [...new Set([...partDrums[role], ...mapped.filter(n => partInteger(n, 0, 127))])].sort((a, b) => a - b) };
}

// The notes of one phrase. A melodic part has a range of pitches, a drum part a list of them.
export function validatePartNotes(notes: unknown, steps: number, { range, drums }: { range?: readonly number[]; drums?: readonly number[] }, wrong: string) {
  partCheck(Array.isArray(notes) && notes.length >= 1 && notes.length <= 96, wrong);
  const seen = new Set<string>();
  for (const note of notes as unknown[]) {
    partCheck(Array.isArray(note) && note.length === 4, wrong);
    const [start, pitch, length, velocity] = note as unknown[];
    partCheck(partInteger(start, 0, steps - 1) && partInteger(length, 1, steps - start) && partInteger(velocity, 1, 127) &&
      partInteger(pitch, 0, 127) && (range ? pitch >= range[0] && pitch <= range[1] : drums!.includes(pitch)), wrong);
    seen.add(start + ':' + pitch);
  }
  // The same key twice at one moment is one louder note.
  partCheck(seen.size === notes.length, wrong);
}

function validatePartOption(option: unknown, project: PartSong, request: PartRequest): PartOption {
  const wrong = 'Некоректні варіанти партії';
  partCheck(partFields(option, 'feel|notes') && partFeels.includes(option.feel as PartFeel), wrong);
  validatePartNotes(option.notes, partLoop(request) * 16, partPitches(project, request), wrong);
  return option as PartOption;
}

// The plan comes from a model or from the network. Nothing in it is repaired here.
// Three options are asked for. A smaller model sometimes writes fewer, and one good option is better than none.
export function validateParts(plan: unknown, project: PartSong, request: unknown): PartPlan {
  const checked = validatePartRequest(project, request);
  partCheck(partFields(plan, 'options') && Array.isArray(plan.options) && plan.options.length >= 1 && plan.options.length <= 3, 'Некоректні варіанти партії');
  const melodies = plan.options.map(option => validatePartOption(option, project, checked).notes
    .map(([start, pitch]) => start * 128 + pitch).sort((a, b) => a - b).join());
  // Another velocity or length alone is not another idea.
  partCheck(new Set(melodies).size === melodies.length, 'Варіанти партії однакові');
  return plan as PartPlan;
}

// What sounds in the phrase. Muted notes and audio are left out.
function partPhrase(t: PartTrack, first: number, steps: number): PartNote[] {
  const found = new Map<number, PartNote>();
  for (const n of t.notes) {
    if (n.muted || n.src) continue;
    let start = Math.round(n.s) - first, length = Math.max(1, Math.round(n.d));
    // A held note is a part of the harmony even if it began before the phrase.
    if (start < 0 && t.inst !== 'drum') { length += start; start = 0; }
    if (start < 0 || start >= steps || length < 1) continue;
    const key = start * 128 + n.n;
    if (!found.has(key))
      found.set(key, [start, n.n, Math.min(length, steps - start), Math.max(1, Math.min(127, Math.round(n.v * 127)))]);
  }
  return [...found.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

// Keeps strong beats, and kick and snare before the other drums.
export function partThin(notes: PartNote[], drum: boolean, room: number) {
  const weight = ([start, pitch]: PartNote) => (drum && pitch !== 36 && pitch !== 38 ? 5 : 0) +
    (start % 16 === 0 ? 0 : start % 8 === 0 ? 1 : start % 4 === 0 ? 2 : start % 2 === 0 ? 3 : 4);
  const kept: PartNote[] = [];
  for (const note of [...notes].sort((a, b) => weight(a) - weight(b) || a[0] - b[0] || a[1] - b[1])) {
    room -= JSON.stringify(note).length + 1;
    if (room < 0) break;
    kept.push(note);
  }
  return kept.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

const partSections = { i: 'intro', v: 'verse', h: 'chorus', d: 'drop', b: 'bridge', f: 'outro' };

// Leaves the computer, so it has numbers and fixed words only: no names, titles, lyrics, samples or locked tracks.
// `spent` is the size of the conversation that goes along. The question keeps its size, so fewer notes fit.
export function partContext(project: PartSong, request: PartRequest, spent = 0) {
  const { role, track, from, to, mode } = request;
  const first = (from - 1) * 16, steps = partLoop(request) * 16;
  const { range, drums } = partPitches(project, request);
  type Entry = { index: number; kind: number; role: PartRole; muted?: true; notes: PartNote[]; cut?: number };
  const context = {
    tempo: project.bpm, key: keys[project.key], mode: project.mode,
    scale: scale[project.mode].map(n => keys[(n + project.key) % 12]).join(' '),
    role, work: mode, bars: partLoop(request), steps, repeatedOver: to - from + 1,
    ...(range ? { lowestPitch: range[0], highestPitch: range[1] } : { drumPitches: drums }),
    sections: project.sections.flatMap(z => {
      const length = Math.min(to, z.start + z.bars) - Math.max(from - 1, z.start);
      return length > 0 ? [{ kind: z.plain ? 'section' : partSections[z.id], bars: length }] : [];
    }),
    target: track as number | 'new', replacedNotes: [] as PartNote[], replacedCut: 0,
    tracks: [] as Entry[], lockedCount: project.tracks.filter(t => t.lock).length, omittedTracks: 0,
  };
  let room = partBudget.all - spent - JSON.stringify(context).length;
  if (track !== 'new' && mode === 'replace') {
    const target = project.tracks[track - 1];
    const notes = partPhrase({ ...target, notes: target.notes.filter(n => partReplaced(n, request)) }, first, steps);
    context.replacedNotes = partThin(notes, target.inst === 'drum', partBudget.track);
    context.replacedCut = notes.length - context.replacedNotes.length;
    room -= JSON.stringify(context.replacedNotes).length + 2;
  }
  const order: PartRole[] = ['bass', 'drums', 'chords', 'lead', 'atmosphere', 'percussion'];
  const list = project.tracks.flatMap((t, i) => {
    if (t.lock || t.inst === 'audio' || i + 1 === track) return [];
    const entry: Entry = { index: i + 1, kind: t.kind, role: trackRole(t) as PartRole, ...(t.mute ? { muted: true } : {}), notes: [] };
    const notes = partPhrase(t, first, steps);
    return [{ entry, notes, drum: t.inst === 'drum', rank: order.indexOf(entry.role) + (t.mute ? 10 : 0) + (notes.length ? 0 : 100) }];
  }).sort((a, b) => a.rank - b.rank || a.entry.index - b.entry.index);
  for (const { entry, notes, drum } of list) {
    const free = Math.min(room, partBudget.track) - JSON.stringify({ ...entry, cut: 9999 }).length - 1;
    if (free < 0) { context.omittedTracks++; continue; }
    entry.notes = partThin(notes, drum, free);
    if (entry.notes.length < notes.length) entry.cut = notes.length - entry.notes.length;
    context.tracks.push(entry);
    room -= JSON.stringify(entry).length + 1;
  }
  context.tracks.sort((a, b) => a.index - b.index);
  return context;
}

// Writes one option into the given project and returns the index of its track. A new track comes from the caller,
// because the editor knows the instruments. Nothing changes when it throws.
export function applyPartOption(
  project: PartSong, request: PartRequest, option: PartOption, newTrack?: PartTrack,
): number {
  const { track, role, from, to, mode } = validatePartRequest(project, request);
  const { notes } = validatePartOption(option, project, request);
  const first = (from - 1) * 16, end = to * 16, loop = partLoop(request) * 16;
  const lane = track === 'new' ? newTrack : project.tracks[track - 1];
  partCheck(lane && (track !== 'new' || !lane.lock && !lane.notes.length && !lane.takes.length &&
    lane.inst !== 'audio' && (lane.inst === 'drum') === isPartDrum(role)), 'Нова доріжка не підходить до партії');

  // A whole section where the replaced part was silent stays silent: a break without drums is a part of the song.
  const silent = mode === 'add' ? [] : project.sections.filter(z => z.start >= from - 1 && z.start + z.bars <= to &&
    !lane.notes.some(n => partReplaced(n, request) && n.s >= z.start * 16 && n.s < (z.start + z.bars) * 16));
  const rests = (s: number) => silent.some(z => s >= z.start * 16 && s < (z.start + z.bars) * 16);
  const added: PartEvent[] = [];
  for (const [start, pitch, length, velocity] of notes) {
    // Another note of the same pitch would stop this one in a MIDI file, so it ends there.
    const next = Math.min(...notes.filter(n => n[1] === pitch && n[0] > start).map(n => n[0]), start + length);
    for (let s = first + start; s < end; s += loop)
      if (!rests(s)) added.push({ s, n: pitch, d: Math.min(next - start, end - s), v: velocity / 127 });
  }
  const kept = mode === 'replace' ? lane.notes.filter(n => !partReplaced(n, request)) : lane.notes;
  const others = project.tracks.reduce((sum, t) => sum + (t === lane ? 0 : t.notes.length) + t.takes.length, 0);
  partCheck(kept.length + added.length <= 100000 && others + kept.length + added.length <= 250000, 'Забагато подій у проєкті');

  // Clips without a saved border grow and split with their notes. Save the ones that touch the range
  // before the notes change, so that every clip keeps its place.
  const saved = Array.isArray(lane.regions) ? lane.regions : [], starts = new Set(saved.map(r => r?.start));
  const clips = trackRegions(lane, project.sections).filter(r => r.start <= to && r.start + r.bars >= from - 1);
  const fresh: { start: number; bars: number }[] = [];
  for (const z of project.sections) {
    if (silent.includes(z)) continue;
    const stop = Math.min(to, z.start + z.bars);
    for (let b = Math.max(from - 1, z.start), open = false; b < stop; b++) {
      if (clips.some(r => b >= r.start && b < r.start + r.bars)) open = false;
      else if (open) fresh[fresh.length - 1].bars++;
      else { fresh.push({ start: b, bars: 1 }); open = true; }
    }
  }
  lane.regions = [...saved, ...clips.filter(r => !starts.has(r.start)), ...fresh];
  lane.notes = kept.concat(added).sort((a, b) => a.s - b.s || a.n - b.n);
  if (track !== 'new') return track - 1;
  return project.tracks.push(lane) - 1;
}
