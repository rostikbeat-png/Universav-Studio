import { keys, scale } from './music-theory.ts';
import { isPartDrum, partCheck, partDrums, partFields, partRoles, partThin, partWindows, validatePartNotes } from './part-options.ts';
import { beatSoundList, beatToneSchema, validateBeatTone } from './beat-sounds.ts';
import { validateBlueprint } from '../mix-plan.mjs';

// A whole beat by a model: after the plan it writes six parts, two at a time, each pair with the notes
// of the pairs before it. One answer with all six does not fit in a minute of the free Groq plan.
type BeatRole = import('./part-options.ts').PartRole;
type BeatNote = import('./part-options.ts').PartNote;
type BeatSection = import('./project.d.ts').Section;
type BeatSong = import('./project.d.ts').Project;
type BeatLevel = 'low' | 'medium' | 'high';
type BeatPlace = { energy: BeatLevel; focus: BeatRole };
export type BeatPlan = {
  genre: string; tempo: number; key: string; mode: 'minor' | 'major'; bars: 16 | 24 | 32 | 48 | 64;
  intro: BeatPlace; main: BeatPlace; outro: BeatPlace;
};
export type BeatKind = typeof beatKinds[number];
// `sections` says where the part plays. The hook plays its own phrase, the other sections play the verse.
// `bridge` says how the verse changes in the bridge, without notes of its own: they would not fit in one answer.
// `fill` is one bar that leads to the next section, an empty one is a bar of silence.
// `tone` is the sound of the part, see beat-sounds.ts.
export type BeatPart = { role: BeatRole; tone: import('./beat-sounds.ts').BeatTone; sections: BeatKind[]; verse: BeatNote[]; hook: BeatNote[]; fill: BeatNote[]; bridge: typeof beatBridges[number] };
// `written` are parts of the other steps, so a step can also be written once more when the beat is ready.
// `facts` is what the studio found about the artist or the genre, or an empty text.
export type BeatRequest = { plan: BeatPlan; step: number; written: BeatPart[]; facts: string };

export const beatSteps: readonly (readonly BeatRole[])[] = [['drums', 'percussion'], ['bass', 'chords'], ['lead', 'atmosphere']];
export const beatKinds = ['intro', 'verse', 'hook', 'bridge', 'outro'] as const;
const beatKindOf: Record<BeatSection['id'], BeatKind> = { i: 'intro', v: 'verse', h: 'hook', d: 'hook', b: 'bridge', f: 'outro' };
// A phrase of four bars. Every section of a plan is a whole number of phrases.
export const beatLoop = 64;
export const beatFill = 16;
export const beatBridges = ['verse', 'sparse', 'halftime', 'up', 'down'] as const;
// Other parts play the harmony of the verse meanwhile, so only drums slow down and only melodic parts move by an octave.
export const beatBridgesOf = (role: BeatRole) => beatBridges.filter(b => b === 'verse' || b === 'sparse' || (b === 'halftime') === isPartDrum(role));
// Characters of JSON for the notes of the earlier parts, see partBudget. The facts take a part of them: prose needs
// about half as many tokens as numbers.
const beatBudget = { all: 2200, phrase: 600 };

export const beatFacts = 700;

const beatNoteList = (minItems: number, maxItems: number) => ({ type: 'array', minItems, maxItems, items: {
  type: 'array', minItems: 4, maxItems: 4, items: { type: 'integer', minimum: 0, maximum: 127 },
} });
const beatNotesSchema = beatNoteList(1, 96), beatFillNotes = 32;
export const beatSchema = {
  type: 'object', additionalProperties: false, required: ['parts'], properties: {
    parts: { type: 'array', minItems: 2, maxItems: 2, items: {
      type: 'object', additionalProperties: false, required: ['role', 'tone', 'sections', 'verse', 'hook', 'fill', 'bridge'], properties: {
        role: { type: 'string', enum: partRoles },
        tone: beatToneSchema,
        sections: { type: 'array', minItems: 1, maxItems: beatKinds.length, items: { type: 'string', enum: beatKinds } },
        verse: beatNotesSchema, hook: beatNotesSchema, fill: beatNoteList(0, beatFillNotes),
        bridge: { type: 'string', enum: beatBridges },
      },
    } },
  },
};

export const beatPitches = (role: BeatRole) => isPartDrum(role) ? { drums: partDrums[role] } : { range: partWindows[role] };

// The sections of a plan. The preview and the finished song use the same ones.
export function planSections(plan: Pick<BeatPlan, 'genre' | 'bars'>): BeatSection[] {
  const drop = ['dark trap', 'drill', 'phonk', 'rage', 'house', 'dnb', 'hard techno'].includes(plan.genre) ? 'd' : 'h';
  const spans: Record<BeatPlan['bars'], [BeatSection['id'], number][]> = {
    16: [['i', 4], ['v', 4], [drop, 4], ['f', 4]],
    24: [['i', 4], ['v', 8], [drop, 4], ['b', 4], ['f', 4]],
    32: [['i', 4], ['v', 8], [drop, 8], ['b', 4], [drop, 4], ['f', 4]],
    48: [['i', 4], ['v', 12], [drop, 8], ['b', 8], ['v', 4], [drop, 8], ['f', 4]],
    64: [['i', 8], ['v', 16], [drop, 8], ['b', 8], ['v', 8], [drop, 8], ['f', 8]],
  };
  let start = 0;
  return spans[plan.bars].map(([id, bars]) => {
    const section = { id, start, bars };
    start += bars;
    return section;
  });
}
export const planPlace = (plan: BeatPlan, id: BeatSection['id']) => id === 'i' ? plan.intro : id === 'f' ? plan.outro : plan.main;
// The energy and the focus of a section change how loud its notes are.
export function planVelocity(plan: BeatPlan, id: BeatSection['id'], role: BeatRole, velocity: number) {
  const { energy, focus } = planPlace(plan, id);
  return Math.max(.015, Math.min(1, velocity * { low: .65, medium: .85, high: 1 }[energy] * (focus === role ? 1.12 : .9)));
}

function validateBeatPart(part: unknown): BeatPart {
  const wrong = 'Некоректні партії біта';
  partCheck(partFields(part, 'bridge|fill|hook|role|sections|tone|verse') && partRoles.includes(part.role as BeatRole), wrong);
  const { role, sections, tone } = part as BeatPart;
  validateBeatTone(tone, role);
  partCheck(beatBridgesOf(role).includes(part.bridge as BeatPart['bridge']), wrong);
  partCheck(Array.isArray(sections) && sections.length >= 1 && new Set(sections).size === sections.length &&
    sections.every(kind => beatKinds.includes(kind)), wrong);
  for (const notes of [part.verse, part.hook]) validatePartNotes(notes, beatLoop, beatPitches(role), wrong);
  partCheck(Array.isArray(part.fill) && part.fill.length <= beatFillNotes, wrong);
  if (part.fill.length) validatePartNotes(part.fill, beatFill, beatPitches(role), wrong);
  return part as BeatPart;
}

export function validateBeatRequest(request: unknown): BeatRequest {
  const wrong = 'Некоректний запит на біт';
  partCheck(partFields(request, 'facts|plan|step|written') && Array.isArray(request.written) &&
    typeof request.facts === 'string' && request.facts.length <= beatFacts && !/[\x00-\x1f\x7f]/.test(request.facts), wrong);
  const roles = beatSteps[request.step as number];
  partCheck(typeof request.step === 'number' && roles, wrong);
  validateBlueprint(request.plan);
  const written = request.written.map(part => validateBeatPart(part).role);
  partCheck(new Set(written).size === written.length && !written.some(role => roles.includes(role)), wrong);
  return request as BeatRequest;
}

// The answer comes from a model or from the network. Nothing in it is repaired here.
export function validateBeat(answer: unknown, request: BeatRequest): { parts: BeatPart[] } {
  partCheck(partFields(answer, 'parts') && Array.isArray(answer.parts), 'Некоректні партії біта');
  partCheck(answer.parts.map(part => validateBeatPart(part).role).join() === beatSteps[request.step].join(), 'Некоректні партії біта');
  return answer as { parts: BeatPart[] };
}

// Leaves the computer. It has the plan, what the model itself wrote and public facts, nothing of any project.
export function beatContext({ plan, step, written, facts }: BeatRequest) {
  // Percussion says nothing about the harmony, and the drums already give the rhythm.
  const parts = partRoles.flatMap(role => written.filter(part => part.role === role && role !== 'percussion'));
  const room = Math.min(beatBudget.phrase, Math.floor((beatBudget.all - facts.length / 2) / (parts.length * 2 || 1)));
  return {
    genre: plan.genre, tempo: plan.tempo, key: plan.key, mode: plan.mode,
    scale: scale[plan.mode].map(n => keys[(n + keys.indexOf(plan.key)) % 12]).join(' '),
    ...(facts ? { about: facts } : {}),
    steps: beatLoop,
    song: planSections(plan).map(({ id, bars }) => ({ kind: beatKindOf[id], bars, ...planPlace(plan, id) })),
    write: beatSteps[step].map(role => {
      const { drums, range } = beatPitches(role);
      return { role, ...(range ? { lowestPitch: range[0], highestPitch: range[1] } : { drumPitches: drums }) };
    }),
    // Only the sounds of this step. The melodic instruments share one list.
    sounds: step === 2 ? { 'lead and atmosphere': beatSoundList('lead') } : Object.fromEntries(beatSteps[step].map(role => [role, beatSoundList(role)])),
    written: parts.map(({ role, tone, sections, verse, hook }) => {
      const drum = isPartDrum(role), kept = { verse: partThin(verse, drum, room), hook: partThin(hook, drum, room) };
      const cut = verse.length + hook.length - kept.verse.length - kept.hook.length;
      return { role, sound: tone.sound, sections, ...kept, ...(cut ? { cut } : {}) };
    }),
  };
}

function bridgePhrase({ role, verse, bridge }: BeatPart): BeatNote[] {
  if (bridge === 'halftime') return verse.filter(n => n[0] < beatLoop / 2).map(([s, n, d, v]): BeatNote => [s * 2, n, Math.min(d * 2, beatLoop - s * 2), v]);
  if (bridge === 'sparse') return verse.filter(n => n[0] % 4 === 0);
  const [lowest, highest] = beatPitches(role).range ?? [0, 127], move = { up: 12, down: -12, verse: 0 }[bridge];
  // The whole phrase moves or stays, a melody must not break in the middle.
  return verse.every(n => n[1] + move >= lowest && n[1] + move <= highest) ? verse.map(([s, n, d, v]): BeatNote => [s, n + move, d, v]) : verse;
}

// Puts the parts in place of the notes that the built-in generator wrote for the same plan. The first six tracks
// of a new project have the order of partRoles. A part that the model did not write keeps the notes of the generator.
export function applyBeat(project: Pick<BeatSong, 'tracks'>, plan: BeatPlan, parts: readonly BeatPart[]) {
  const song = planSections(plan);
  for (const part of parts.map(validateBeatPart)) {
    const { role, sections, verse, hook, fill } = part, other = bridgePhrase(part), bridge = other.length ? other : verse;
    project.tracks[partRoles.indexOf(role)].notes = song.flatMap(({ id, start, bars }, at) => {
      const kind = beatKindOf[id], phrase = kind === 'hook' ? hook : kind === 'bridge' ? bridge : verse;
      // The plan was approved, so the instrument it puts in front plays there in any case.
      if (!sections.includes(kind) && planPlace(plan, id).focus !== role) return [];
      // The last bar of every eight and of the section leads to what comes next. The song ends without one.
      const turn = beatLoop - beatFill, turned: BeatNote[] = [
        ...phrase.filter(n => n[0] < turn).map(([s, n, d, v]): BeatNote => [s, n, Math.min(d, turn - s), v]),
        ...fill.map(([s, n, d, v]): BeatNote => [s + turn, n, d, v]),
      ];
      const loops = bars * 16 / beatLoop, last = at === song.length - 1;
      return Array.from({ length: loops }, (_, i) => {
        const end = i === loops - 1, notes = !(last && end) && (end || i % 2 === 1) ? turned : phrase;
        return notes.map(([s, n, length, velocity]) => {
          // Another note of the same pitch stops this one, see applyPartOption().
          const next = Math.min(...notes.filter(other => other[1] === n && other[0] > s).map(other => other[0]), s + length);
          return { s: start * 16 + i * beatLoop + s, n, d: next - s, v: planVelocity(plan, id, role, velocity / 127) };
        });
      }).flat();
    }).sort((a, b) => a.s - b.s || a.n - b.n);
  }
}
