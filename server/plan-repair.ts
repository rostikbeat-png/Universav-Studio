// Models know the music but slip in the form: "110" instead of 110, a note one step too long, the same edit twice.
// A small slip must not cost the whole answer. Every plan from here still goes through the strict check of its task,
// and the user sees it before anything changes. Fields that nobody asked for stay, so that check refuses them.
import { originalGenres, blueprintSchema } from '../src/mix-plan.mjs';
import { partContext, partFeels, partLoop } from '../src/core/part-options.ts';
import type { PartNote, PartOption, PartRequest } from '../src/core/part-options.ts';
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

export function repairBlueprint(plan: unknown): unknown {
  if (!record(plan)) return plan;
  const tempo = numeric(plan.tempo), length = numeric(plan.bars), genre = String(plan.genre).trim().toLowerCase();
  const {minimum, maximum} = blueprintSchema.properties.tempo, lengths: number[] = blueprintSchema.properties.bars.enum;
  return {...plan,
    ...(originalGenres.includes(genre) ? {genre} : {}),
    ...(tempo === undefined ? {} : {tempo: clamp(Math.round(tempo), minimum, maximum)}),
    ...(length === undefined ? {} : {bars: lengths.reduce((a, b) => Math.abs(b - length) < Math.abs(a - length) ? b : a)})};
}

// Drum sounds of General MIDI that the kits do not have, and their nearest neighbours.
const drumLike: Record<number, number[]> = {35: [36], 36: [39], 37: [38, 39], 38: [39], 39: [38], 40: [38, 39], 44: [42], 46: [42], 49: [46], 51: [42],
  53: [42], 54: [42], 55: [46], 57: [49, 46], 59: [42], 69: [42], 70: [42], 82: [42]};

export function repairParts(plan: unknown, project: Project, request: PartRequest): unknown {
  if (!record(plan) || !Array.isArray(plan.options)) return plan;
  const {lowestPitch, highestPitch, drumPitches} = partContext(project, request) as {lowestPitch?: number; highestPitch?: number; drumPitches?: number[]};
  const steps = partLoop(request) * 16, options: PartOption[] = [], seen = new Set<string>();
  function pitchOf(n: number) {
    if (drumPitches) return [n, ...(drumLike[n] ?? [])].find(k => drumPitches.includes(k));
    // The same note in the nearest octave that the part may use.
    while (n < lowestPitch!) n += 12;
    while (n > highestPitch!) n -= 12;
    return n < lowestPitch! ? undefined : n;
  }
  for (const option of plan.options) {
    if (!record(option) || !Array.isArray(option.notes)) continue;
    const notes = new Map<string, PartNote>();
    for (const note of option.notes as unknown[]) {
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
    const list = [...notes.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 96);
    const melody = list.map(([start, pitch]) => start + ':' + pitch).join();
    if (!list.length || seen.has(melody) || options.length === 3) continue;
    seen.add(melody);
    options.push({...option, notes: list, feel: partFeels.find(f => f === option.feel) ?? partFeels.find(f => !options.some(o => o.feel === f))!});
  }
  return {...plan, options};
}
