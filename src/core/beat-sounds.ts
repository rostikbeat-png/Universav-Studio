import { isPartDrum, partCheck, partFields, partRoles } from './part-options.ts';

// The sounds that a model can choose for the parts of a new beat, by name. A name stands for settings of the studio
// sampler and synthesizers, so an answer never holds a file, a sound id or a free text.
type SoundRole = import('./part-options.ts').PartRole;
type SoundTrack = import('./project.d.ts').Track;
type SoundSong = Pick<import('./project.d.ts').Project, 'swing' | 'kit' | 'master'> & { tracks: SoundTrack[] };
// All numbers are from 0 to 100. The middle of `bright` is the sound as it is. The song takes the swing of the drums.
export type BeatTone = { sound: string; bright: number; drive: number; echo: number; space: number; swing: number };
type BeatSound = {
  hint: string; uk: string; en: string;
  // Makes all sounds of a list equally loud, measured on the same notes.
  gain: number;
  set: Partial<SoundTrack> & { inst: SoundTrack['inst'] };
  // Recordings by their pitch: the one nearest to the notes of the part plays.
  roots?: Record<number, string>;
  kit?: number;
  chorus?: number;
};
type SoundTools = {
  kit: (index: number) => Record<string, string>;
  fx: (id: string, value: number) => SoundTrack['rack'][number];
  limiter: () => SoundTrack['rack'][number];
};

const beatKit = (kit: number, mix: number, gain: number, cut: number, hint: string, uk: string, en: string): BeatSound =>
  ({ hint, uk, en, gain, kit, set: { inst: 'drum', mix, cut, attack: .001, release: .08 } });
const beatPercussion = (map: Record<string, string>, gain: number, hint: string, uk: string, en: string): BeatSound =>
  ({ hint, uk, en, gain, set: { inst: 'drum', soundProfile: 'trap-percussion', mix: 1, map: { 49: 'v148', ...map }, cut: 14000, attack: .002, release: .2 } });
const beatRecording = (roots: Record<number, string>, gain: number, hint: string, uk: string, en: string, set: Partial<SoundTrack> = {}): BeatSound =>
  ({ hint, uk, en, gain, roots, set: { inst: 'sample', cut: 9000, attack: .003, release: .25, ...set } });
const beatSynth = (set: Partial<SoundTrack>, gain: number, hint: string, uk: string, en: string, chorus?: number): BeatSound =>
  ({ hint, uk, en, gain, ...(chorus ? { chorus } : {}), set: { inst: 'synth', detune: 0, second: 'sine', attack: .006, release: .2, ...set } });

const beatMelodic: Record<string, BeatSound> = {
  piano: { hint: 'upright piano', uk: 'Піаніно', en: 'Piano', gain: 1.2,
    set: { inst: 'sample', soundProfile: 'upright-multisample', sample: 'v284', cut: 4900, attack: .005, release: .36 } },
  keys: beatSynth({ inst: 'fm', wave: 'sine', cut: 5000, release: .35 }, .95, 'warm electric keys', 'Електропіано', 'Electric keys'),
  organ: beatRecording({ 48: 'v309', 60: 'v308', 66: 'v312', 81: 'v303' }, .86, 'soft pipe organ', 'Орган', 'Organ'),
  bells: beatRecording({ 79: 'v245', 84: 'v240', 91: 'v226' }, .87, 'glassy glockenspiel', 'Дзвіночки', 'Bells', { release: .6 }),
  marimba: beatRecording({ 55: 'v229', 59: 'v239', 65: 'v242', 72: 'v223', 79: 'v246', 83: 'v224' }, .81, 'wooden, short', 'Маримба', 'Marimba'),
  harp: beatRecording({ 45: 'v431', 52: 'v418', 55: 'v425', 59: 'v429', 62: 'v426', 65: 'v432', 69: 'v423', 72: 'v420', 76: 'v437', 79: 'v422', 83: 'v417' },
    .87, 'plucked, close to a guitar', 'Арфа', 'Harp', { release: .4 }),
  strings: beatRecording({ 55: 'v503', 62: 'v488', 66: 'v505', 69: 'v509', 79: 'v500', 83: 'v502', 86: 'v506' }, 1.27, 'orchestra, held up to 2 s', 'Струнні', 'Strings', { attack: .06, release: .5 }),
  violin: beatRecording({ 57: 'v359', 67: 'v379', 79: 'v382', 84: 'v370' }, .81, 'solo, held up to 2 s', 'Скрипка', 'Violin', { attack: .03 }),
  pizzicato: beatRecording({ 55: 'v504', 59: 'v499', 62: 'v493', 66: 'v498', 69: 'v494', 72: 'v490', 76: 'v486', 79: 'v491' }, 1.16, 'plucked strings, short', 'Піцикато', 'Pizzicato'),
  flute: beatRecording({ 69: 'v450', 72: 'v452', 76: 'v440', 81: 'v443', 84: 'v455', 88: 'v451' }, .91, 'short flute notes', 'Флейта', 'Flute'),
  trumpet: beatRecording({ 53: 'v466', 57: 'v467', 60: 'v460', 63: 'v471', 65: 'v477', 67: 'v480', 70: 'v470', 74: 'v479', 77: 'v463', 84: 'v464' }, 1.11, 'short brass stabs', 'Труба', 'Trumpet'),
  pluck: beatSynth({ soundProfile: 'trap-pluck', wave: 'triangle', cut: 3100, attack: .007, release: .24, detune: 4 }, .93, 'soft synth pluck', 'Синт-плак', 'Synth pluck'),
  saw: beatSynth({ wave: 'sawtooth', second: 'sawtooth', detune: 16, cut: 4200 }, 1.19, 'wide aggressive synth, rage or rave', 'Пилчастий синт', 'Saw synth', .2),
  square: beatSynth({ wave: 'square', second: 'square', detune: 7, cut: 3000 }, .68, 'hollow retro or game synth', 'Квадратний синт', 'Square synth'),
  pad: beatSynth({ soundProfile: 'trap-pad', wave: 'triangle', detune: 10, cut: 1550, attack: .22, release: .85 }, 1.11, 'soft, slow', 'М’який пад', 'Soft pad', .13),
  darkpad: beatSynth({ soundProfile: 'trap-pad', wave: 'sawtooth', second: 'triangle', detune: 14, cut: 700, attack: .3, release: 1.1 }, 1.3, 'deep, gloomy, slow', 'Темний пад', 'Dark pad', .13),
};
const beatDrums: Record<string, BeatSound> = {
  808: { hint: 'tight modern trap', uk: 'Набір 808', en: '808 kit', gain: 1, kit: 0,
    set: { inst: 'drum', soundProfile: 'trap-drums', mix: 1, map: { 38: 'v34', 39: 'v43', 42: 'v162', 46: 'v171' }, cut: 17000, attack: .001, release: .08 } },
  electronic: beatKit(0, .24, .84, 17000, 'drum machine', 'Драм-машина', 'Drum machine'),
  drill: beatKit(1, .34, .85, 17000, 'drill or phonk, harder', 'Набір дріл', 'Drill kit'),
  boombap: beatKit(2, .65, .82, 12000, 'dusty sampled hits', 'Набір бум-беп', 'Boom bap kit'),
  live: beatKit(3, .94, .55, 16000, 'recorded acoustic drums', 'Живі барабани', 'Live drums'),
  lofi: beatKit(4, .67, 1, 7000, 'muffled, soft', 'Набір лоу-фай', 'Lo-fi kit'),
  house: beatKit(5, .32, .87, 17000, 'club', 'Набір хаус', 'House kit'),
};
const beatPercussions: Record<string, BeatSound> = {
  trap: beatPercussion({ 42: 'v168', 39: 'v119', 46: 'v154' }, 1, 'cabasa, tambourine', 'Кабаса і тамбурин', 'Cabasa and tambourine'),
  shakers: beatPercussion({ 42: 'v125', 39: 'v113', 46: 'v119' }, 1.4, 'maraca, wood click', 'Маракас і дерево', 'Maraca and wood'),
  latin: beatPercussion({ 42: 'v162', 39: 'v72', 46: 'v107' }, .6, 'conga, bongo', 'Конга і бонго', 'Conga and bongo'),
  metal: beatPercussion({ 42: 'v158', 39: 'v46', 46: 'v175' }, .77, 'triangle, rim', 'Трикутник і рим', 'Triangle and rim'),
};
const beatBasses: Record<string, BeatSound> = {
  808: beatSynth({ soundProfile: 'trap-808', wave: 'sine', cut: 520, attack: .008, release: .075 }, 1, 'long sub with a punch', 'Бас 808', '808 bass'),
  sub: beatSynth({ wave: 'sine', second: 'triangle', cut: 400, release: .06 }, 1.3, 'clean, round', 'Саб-бас', 'Sub bass'),
  reese: beatSynth({ wave: 'sawtooth', second: 'sawtooth', detune: 18, cut: 650, release: .1 }, 1.6, 'moving, dark, dnb or phonk', 'Різ-бас', 'Reese bass'),
  square: beatSynth({ wave: 'square', cut: 800, release: .06 }, 1.08, 'buzzing, house or rage', 'Квадратний бас', 'Square bass'),
  fm: beatSynth({ inst: 'fm', wave: 'sine', cut: 2200, release: .08 }, 1.6, 'knocking electric', 'FM-бас', 'FM bass'),
  upright: beatRecording({ 28: 'v336', 30: 'v325', 31: 'v323', 40: 'v347', 42: 'v345', 45: 'v332' }, 2.1, 'plucked double bass, jazz', 'Контрабас', 'Double bass', { cut: 3500, release: .1 }),
};
export const beatSounds: Record<SoundRole, Record<string, BeatSound>> = {
  drums: beatDrums, bass: beatBasses, chords: beatMelodic, lead: beatMelodic, atmosphere: beatMelodic, percussion: beatPercussions,
};
const beatToneFields = ['bright', 'drive', 'echo', 'space', 'swing'] as const;
const beatToneAmount = { type: 'integer', minimum: 0, maximum: 100 };
export const beatToneSchema = {
  type: 'object', additionalProperties: false, required: ['sound', ...beatToneFields], properties: {
    sound: { type: 'string', enum: [...new Set(partRoles.flatMap(role => Object.keys(beatSounds[role])))] },
    bright: beatToneAmount, drive: beatToneAmount, echo: beatToneAmount, space: beatToneAmount, swing: beatToneAmount,
  },
};

// Volume and place in the panorama of every role, from the trap sounds of the studio.
const beatPlaces: Record<SoundRole, Pick<SoundTrack, 'vol' | 'pan' | 'duck'>> = {
  drums: { vol: .48, pan: 0, duck: 0 }, bass: { vol: .38, pan: 0, duck: .25 }, chords: { vol: .34, pan: -.12, duck: 0 },
  lead: { vol: .28, pan: .15, duck: 0 }, atmosphere: { vol: .16, pan: 0, duck: .13 }, percussion: { vol: .22, pan: .11, duck: 0 },
};

// When the model chose nothing usable, and for the parts that the studio rules wrote.
export function beatTone(role: SoundRole, genre: string): BeatTone {
  const kits: Record<string, string> = { drill: 'drill', phonk: 'drill', 'boom bap': 'boombap', 'lo-fi': 'lofi', house: 'house', dnb: 'house',
    'hard techno': 'house', rock: 'live', 'r&b': 'lofi', 'cinematic strings': 'live', ambient: 'lofi', pop: 'electronic', 'afro dancehall': 'electronic' };
  const slow = ['boom bap', 'lo-fi', 'r&b'].includes(genre);
  const sound = { drums: kits[genre] ?? '808', bass: '808', chords: 'piano', lead: 'pluck', atmosphere: 'pad', percussion: 'trap' }[role];
  const space = { drums: 0, bass: 0, chords: 28, lead: 30, atmosphere: 34, percussion: 12 }[role];
  return { sound, bright: 50, drive: 0, echo: role === 'lead' ? 30 : 0, space, swing: slow ? 45 : 8 };
}

export function validateBeatTone(tone: unknown, role: SoundRole) {
  const wrong = 'Некоректні звуки біта';
  partCheck(partFields(tone, 'bright|drive|echo|sound|space|swing') && typeof tone.sound === 'string' && Object.hasOwn(beatSounds[role], tone.sound), wrong);
  partCheck(beatToneFields.every(field => Number.isInteger(tone[field]) && (tone[field] as number) >= 0 && (tone[field] as number) <= 100), wrong);
}

// The names with a few words about each, for the model.
export const beatSoundList = (role: SoundRole) => Object.fromEntries(Object.entries(beatSounds[role]).map(([name, { hint }]) => [name, hint]));

// The recording nearest to the notes of the track.
function nearestRoot(track: SoundTrack, roots: Record<number, string>) {
  const pitches = track.notes.map(note => note.n).sort((a, b) => a - b), middle = pitches[pitches.length >> 1] ?? 60;
  return roots[Object.keys(roots).map(Number).reduce((best, root) => Math.abs(root - middle) < Math.abs(best - middle) ? root : best)];
}

// Sets one track to the chosen sound. The notes stay, and choose the nearest recording.
export function applyBeatTone(track: SoundTrack, role: SoundRole, tone: BeatTone, { kit, fx }: Pick<SoundTools, 'kit' | 'fx'>) {
  const preset = beatSounds[role][tone.sound], { set, roots, chorus } = preset, place = beatPlaces[role];
  delete track.soundProfile;
  Object.assign(track, structuredClone({ map: {}, ...set }), place);
  if (isPartDrum(role) && preset.kit !== undefined && !set.map) track.map = kit(preset.kit);
  if (roots) track.sample = nearestRoot(track, roots);
  const amount = (value: number, most: number) => +(value / 100 * most).toFixed(2), drive = amount(tone.drive, .6);
  // Quiet high notes must not vanish under the filter.
  track.cut = Math.round(Math.max(role === 'bass' ? 200 : 500, Math.min(18000, set.cut! * 2 ** ((tone.bright - 50) / 25))));
  // The drive effect makes a sound louder, a quiet one more than a loud one.
  const loss = role === 'drums' || role === 'bass' ? .2 : .35;
  track.vol = +Math.min(1.35, place.vol * preset.gain * (1 + 6 * drive) ** -loss).toFixed(3);
  track.rack = [['drive', drive], ['chorus', chorus ?? 0], ['delay', amount(tone.echo, .5)], ['verb', amount(tone.space, .6)]]
    .flatMap(([id, value]) => value ? [fx(id as string, value as number)] : []);
}

// The user picks a sound for a track by hand: notes, loudness, place and effects stay.
export function applyInstrument(track: SoundTrack, role: SoundRole, name: string, kit: SoundTools['kit']) {
  const { set, roots, kit: index } = beatSounds[role][name];
  delete track.soundProfile;
  Object.assign(track, structuredClone({ map: {}, ...set }));
  if (index !== undefined && !set.map) track.map = kit(index);
  if (roots) track.sample = nearestRoot(track, roots);
}
// The name of a sound that was picked from the lists of these roles, or an empty text for anything else.
export function instrumentOf(track: SoundTrack, roles: readonly SoundRole[]) {
  for (const role of roles) for (const [name, { set, roots, kit }] of Object.entries(beatSounds[role])) {
    const same = (['inst', 'soundProfile', 'wave', 'second', 'detune', 'mix'] as const)
      .every(key => set[key] === undefined || set[key] === track[key]) && set.soundProfile === track.soundProfile;
    const files = roots ? Object.values(roots).includes(track.sample!) : set.sample === undefined || set.sample === track.sample;
    // A kit without a map of its own, and synthesizers that differ only in brightness.
    const rest = set.map ? JSON.stringify(set.map) === JSON.stringify(track.map) : kit === undefined || set.release === track.release;
    if (same && files && rest) return role + '/' + name;
  }
  return '';
}

// All six tracks of a new beat get sounds of one loudness, also those that the studio rules wrote.
export function applyBeatSounds(song: SoundSong, genre: string, parts: readonly { role: SoundRole; tone: BeatTone }[], tools: SoundTools) {
  partRoles.forEach((role, i) => {
    const tone = parts.find(part => part.role === role)?.tone ?? beatTone(role, genre);
    validateBeatTone(tone, role);
    applyBeatTone(song.tracks[i], role, tone, tools);
    if (role !== 'drums') return;
    song.swing = +(tone.swing / 100 * .48).toFixed(3);
    song.kit = beatSounds.drums[tone.sound].kit!;
  });
  song.master.vol = .82;
  song.master.rack = [tools.limiter()];
}
