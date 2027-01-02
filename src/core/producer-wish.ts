import { parseRequest } from './producer-plan.ts';
import { trackRole } from '../mix-plan.mjs';

type WishSong = import('./project.d.ts').Project;
type WishRole = import('./part-options.ts').PartRole;

// One job of the producer. The first group is what a model may ask for too, see server/assistant-protocol.ts.
// Bars and tracks are one-based. What is left out is chosen by the browser from the selected place.
export type ProducerJob =
  | { op: 'beat'; wish: string }
  | { op: 'part'; role: WishRole; track?: number | 'new'; from?: number; to?: number; mode?: 'add' | 'replace'; wish: string }
  | { op: 'sound'; wish: string }
  | { op: 'stems' | 'notes'; track?: number }
  | { op: 'export'; kind: string }
  | { op: 'balance' | 'analyse' | 'measure' | 'master' }
  // Only words of the user start these.
  | { op: 'song' | 'clip' | 'midside' | 'describe' | 'rules' }
  | { op: 'level'; up: boolean; roles: WishRole[]; track?: number; from?: number; to?: number }
  | { op: 'effect'; effect: string; change: 'add' | 'more' | 'less' | 'off'; amount: number; roles: WishRole[]; track?: number }
  | { op: 'variant'; kind: 'scheme' | 'sounds' | 'notes' }
  | { op: 'explain'; term: string }
  | { op: 'open'; page: 'library' | 'online' | 'reference' | 'import' | 'record' | 'brief' | 'history' };

// JS \b does not know Cyrillic letters.
const says = (source: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})`, 'iu');

const wishRoles: readonly [WishRole, RegExp][] = [
  ['drums', says('барабан|ударн|бочк|drum|kick')], ['bass', says('бас|808|bass')], ['chords', says('акорд|гармоні|піаніно|фортепіано|chord|harmon|piano')],
  ['lead', says('мелод|лід(?!\\p{L})|melod|lead(?!\\p{L})')], ['atmosphere', says('атмосфер|пад(?:и|ів)?(?!\\p{L})|atmospher|pads?(?!\\p{L})')],
  ['percussion', says('перкус|шейкер|percuss|shaker')],
];
const writes = says('додай|допиши|напиши|склади|створи|зроби|згенер|придумай|перепиши|заміни|потріб|хочу|треба|дай|сделай|создай|add|write|make|create|compose|generate|rewrite|replace|need|want|give');
const rewrites = says('перепиши|заміни|rewrite|replace');
const adds = says('додай|допиши|add(?!\\p{L})');
const songs = says('б[іи]т(?!\\p{L})|бітик|бітос|трек(?!\\p{L})|пісн|композиці|beat(?!\\p{L})|song|track(?! \\d)|instrumental|інструментал');
// "Додай бас у трек", "drums for the song": the song is the place here, not the thing to make.
const inSong = /(?<!\p{L})(?:у|в|на|до|для|під|із|зі|з|in|into|to|for|on|of|from|under)\s+(?:(?:the|this|my|цей|цю|цього|цій|цьому|мій|мою|моєму|моїй|весь|всю|усю)\s+)?(?:біт|трек|пісн|композиц|інструментал|beat|song|track(?! \d)|instrumental)\p{L}*/giu;
// A song that is here already: "зроби цей трек темнішим". Only a word for something new makes it another wish.
const edits = says('(?:цю|цей|цього|цій|мою|мій)(?!\\p{L})|\\p{L}+ш(?:им|ими|ою|ий|а|е|у|і)(?!\\p{L})|більш|менш|(?:біт|трек|пісню)\\s+\\p{L}+(?:им|ою)(?!\\p{L})|the (?:beat|song|track)(?!\\p{L})|(?:this|my|more|less|better)(?!\\p{L})|\\w+er(?!\\p{L})');
const fresh = says('створи|згенер|нов(?:ий|у) |create|generate|new ');
const asks = says('що таке|що означає|навіщо|поясни|розкажи про|what is|what does|what are|explain|why ');

const trackNumber = /(?:доріж\p{L}*|track)\s*#?\s*(\d{1,2})(?!\p{N})/iu;

// The usual amount of an effect, in percent.
const effects: readonly [string, RegExp, number][] = [
  ['verb', says('ревер|reverb'), 25], ['delay', says('диле[йюяї]|деле[йюяї]|ехо(?!\\p{L})|delay|echo'), 25], ['comp', says('компрес|compress'), 40],
  ['drive', says('дисторш|сатурац|овердрайв|distort|saturat|overdrive'), 25], ['chorus', says('хорус'), 30], ['flanger', says('фл[ае]нжер|фл[ае]нджер|flanger'), 30],
  ['phaser', says('ф[ае]й?зер|phaser'), 30], ['crush', says('біткраш|bit ?crush'), 25],
];
// "Реверб на мелодію" is an effect, "мелодія з ревербом" is a part. Words like "more" always mean the effect.
function readEffect(text: string, roles: WishRole[]): ProducerJob[] {
  const found = effects.find(([, words]) => words.test(text));
  if (!found) return [];
  const at = text.search(found[1]), change = says('прибери|забери|вимкни|видали|remove|turn off|delete').test(text) ? 'off' as const :
    says('менш|зменш|слабш|less|weaker').test(text) ? 'less' as const : says('більш|збільш|сильніш|more|stronger').test(text) ? 'more' as const : 'add' as const;
  const between = text.slice(0, at).split(/(?<!\p{L})(?:додай|постав|накинь|увімкни|зроби|хочу|дай|add|put|make|give|want)(?!\p{L})/iu).at(-1)!;
  if (change === 'add' && wishRoles.some(([, words]) => words.test(between))) return [];
  // The number of a track is not an amount.
  const amount = +(/(?<!\p{N})(\d{1,3})(?!\p{N})/u.exec(text.slice(at).replace(trackNumber, ''))?.[1] ?? 0);
  return [{ op: 'effect', effect: found[0], change, amount: amount <= 100 && amount || found[2], roles, ...only(namedPlace(text)) }];
}

// Short facts for a chat without a model.
const terms: readonly [string, RegExp, string, string][] = [
  ['compressor', says('компрес|compress'), 'Компресор робить гучні місця тихішими, тому партія звучить рівніше й щільніше. Поріг каже, від якого рівня він працює, а відношення каже, наскільки сильно.',
    'A compressor turns loud moments down, so a part sounds more even and dense. The threshold says from what level it works, the ratio says how strongly.'],
  ['eq', says('еквалайз|equali[sz]|eq(?!\\p{L})'), 'Еквалайзер підсилює або послаблює частоти. Зайвий низ прибирають з усього, крім баса й бочки, а трохи верху додає розбірливості.',
    'An equalizer boosts or cuts frequencies. Low end is usually removed from everything except the bass and the kick, a little high end adds clarity.'],
  ['reverb', says('ревер|reverb'), 'Реверберація додає простір, ніби звук у кімнаті чи залі. На басі та бочці її майже не ставлять, бо мікс стає мутним.',
    'Reverb adds space, as if the sound were in a room or a hall. It is rarely used on the bass and the kick, because the mix gets muddy.'],
  ['delay', says('дилей|delay|луна(?!\\p{L})'), 'Дилей повторює звук із затримкою. Повтори в темп пісні додають руху й не заважають так, як довга реверберація.',
    'Delay repeats a sound after a pause. Repeats in time with the song add movement and take less space than a long reverb.'],
  ['limiter', says('ліміт|limiter'), 'Лімітер не пускає піки вище заданого рівня. Він стоїть останнім на майстрі, щоб експорт не перевантажувався.',
    'A limiter keeps peaks below a set level. It is the last effect of the master, so that the export does not overload.'],
  ['lufs', says('lufs|гучність у lufs|лафс'), 'LUFS вимірює, наскільки гучно трек сприймає вухо. Стримінги вирівнюють треки приблизно до −14 LUFS.',
    'LUFS measures how loud a track feels to the ear. Streaming services level tracks to about −14 LUFS.'],
  ['swing', says('свінг|swing'), 'Свінг трохи запізнює кожен другий крок ритму. Він робить біт живішим: спробуйте 10–25%.',
    'Swing plays every second step of the rhythm a little late. It makes a beat feel alive: try 10–25%.'],
  ['quantize', says('квантиз|quanti[sz]'), 'Квантизація пересуває ноти на сітку такту. Корисно після запису наживо, але ідеально рівний ритм іноді звучить механічно.',
    'Quantizing moves notes to the grid of the bar. It helps after a live recording, but a perfectly even rhythm can sound mechanical.'],
  ['pan', says('панорам|panning|pan(?!\\p{L})'), 'Панорама розставляє звуки ліворуч і праворуч. Бас, бочку й голос лишають по центру, решту розводять.',
    'Panning places sounds to the left and to the right. The bass, the kick and the voice stay in the centre, the rest is spread.'],
  ['saturation', says('сатурац|saturat'), 'Сатурація додає м’які гармоніки. Бас із нею чутно навіть на телефоні, але забагато звучить брудно.',
    'Saturation adds soft harmonics. It makes a bass audible even on a phone, but too much sounds dirty.'],
];
export const explainTerm = (id: string, language: string) => {
  const term = terms.find(([name]) => name === id);
  return term ? term[language === 'en' ? 3 : 2] : '';
};

type WishSections = WishSong['sections'];
const wishSections: readonly [WishSections[number]['id'], RegExp][] = [
  ['i', says('вступ|інтро|intro')], ['v', says('куплет|verse')], ['h', says('приспів|chorus|hook')],
  ['d', says('дроп|drop(?!\\p{L})')], ['b', says('бридж|bridge')], ['f', says('фінал|аутро|outro')],
];
// The bars, the first section of the named kind or nothing. From 0: the song has no such section.
function namedPlace(text: string, sections: WishSections = []) {
  const bars = /(?:такт\p{L}*|bars?)\s*(\d{1,3})(?:\s*(?:[-–—]|до|по|to)\s*(\d{1,3}))?/iu.exec(text);
  const track = trackNumber.exec(text);
  const kind = bars ? undefined : wishSections.find(([, words]) => words.test(text))?.[0], section = sections.find(z => z.id === kind && !z.plain);
  return { ...(bars ? { from: +bars[1], to: +(bars[2] ?? bars[1]) } : section ? { from: section.start + 1, to: section.start + section.bars } : kind ? { from: 0, to: 0 } : {}), ...(track ? { track: +track[1] } : {}) };
}

// Finds jobs in plain words without a model. Edits by an exact command and edits by the rules of the studio are read
// elsewhere, so an empty list means only that nothing here fits.
export function readWish(text: string, sections?: WishSections): ProducerJob[] {
  const has = (source: string) => says(source).test(text);
  if (asks.test(text)) {
    const term = terms.find(([, words]) => words.test(text));
    if (term) return [{ op: 'explain', term: term[0] }];
  }
  if (has('що (?:є |зараз )?(?:в|у) (?:цій |моїй )?(?:пісні|проєкті|треку)|опиши (?:пісню|проєкт|трек)|what(?:\'s| is) in (?:the|this|my) (?:song|project|track)|describe (?:the|this|my) (?:song|project|track)')) return [{ op: 'describe' }];
  if (has('крок за кроком|покроково|по кроках|step by step')) return [{ op: 'song' }];
  if (has('експорт|вивантаж|збережи (?:як|у|в) |export|render|bounce'))
    return [{ op: 'export', kind: has('mp3') ? 'mp3' : has('midi|міді') ? 'midi' : has('стем|доріжк|stems|zip') ? 'stems' : has('json|проєкт|project') ? 'project' : 'wav' }];
  if (has('mid ?/? ?side|центр і бок|центр та бок')) return [{ op: 'midside' }];
  if (has('стем|розділи|розклади запис|відокрем|виділи (?:вокал|голос|бас)|stems|separate|isolate|split (?:the |this )?(?:recording|audio|vocal)')) return [{ op: 'stems', ...only(namedPlace(text)) }];
  if (has('наспів|наспіва|(?:у|в|на) ноти|аудіо (?:у|в) midi|hum(?:med|ming)?(?!\\p{L})|(?:in)?to (?:notes|midi)')) return [{ op: 'notes', ...only(namedPlace(text)) }];
  if (has('оброби (?:аудіо|кліп)|аудіокліп|наріж|work with (?:an |the )?(?:audio )?clip|slice|chop')) return [{ op: 'clip' }];
  if (has('імпорт|завантаж (?:файл|аудіо|midi)|import|upload')) return [{ op: 'open', page: 'import' }];
  if (has('запиши (?:голос|вокал|мікрофон|звук)|record')) return [{ op: 'open', page: 'record' }];
  if (has('референс|reference')) return [{ op: 'open', page: 'reference' }];
  if (has('бриф|text brief')) return [{ op: 'open', page: 'brief' }];
  if (has('історі|history')) return [{ op: 'open', page: 'history' }];
  if (has('майстеринг|мастеринг|mix ?(?:&|and|і|та) ?master|mastering|master the|відмастер')) return [{ op: 'master' }];
  if (has('(?:ви|за|пере)міря|перевір гучн|lufs|спектр|measure|loudness|spectrum')) return [{ op: 'measure' }];
  if (has('аналіз|проаналіз|analy[sz]')) return [{ op: 'analyse' }];
  const sound = /^\s*(?:знайди|пошукай|шукай|підбери|find|search(?: for)?|look for)\s+(?:мені\s+|me\s+)?(?:(?:an? |the |some )?(?:звук(?:и)?(?!\p{L})|семпл\p{L}*|sounds?|samples?)(?!\p{L}))?\s*:?\s*(.*)$/iu.exec(text);
  if (sound) return [{ op: 'sound', wish: sound[1].trim() }];
  if (has('збаланс|баланс|зведи|звед(?:и|ення)|balance|mix (?:it|the song|this|everything)')) return [{ op: 'balance' }];
  if (has('інш(?:а|у) схем|another structure')) return [{ op: 'variant', kind: 'scheme' }];
  if (has('інші звуки|other sounds|new sounds')) return [{ op: 'variant', kind: 'sounds' }];
  if (has('здивуй|surprise me')) return [{ op: 'variant', kind: 'notes' }];
  // "Бас під бочку" is a bass: what it goes with is not a part to write.
  const wanted = text.replace(/(?<!\p{L})(?:під|до|for|under|to match)\s+(?:the\s+)?\p{L}+/giu, '');
  const roles = wishRoles.filter(([, words]) => words.test(wanted)).map(([role]) => role);
  const effect = readEffect(text, roles);
  if (effect.length) return effect;
  if (has('тихіш|гучніш|голосніш|quieter|louder|softer'))
    return [{ op: 'level', up: has('гучніш|голосніш|louder'), roles, ...namedPlace(text, sections) }];
  const alone = wanted.replace(inSong, ' '), song = songs.test(text.replace(inSong, ' ')), added = adds.test(text);
  if (roles.length && writes.test(text) && (!song || added) && !has('темніш|darker|інш.*мелод|new melody')) {
    const place = namedPlace(text, sections), mode = rewrites.test(text) || edits.test(alone) ? 'replace' as const : added ? 'add' as const : undefined;
    return roles.slice(0, 3).map(role => ({ op: 'part' as const, role, ...place, ...(mode ? { mode } : {}), wish: text }));
  }
  if (!added && (parseRequest(text).fresh || song && writes.test(text)) && (fresh.test(text) || !edits.test(text))) return [{ op: 'beat', wish: text }];
  return [];
}
const only = ({ track }: { track?: number }) => track ? { track } : {};

// A little louder or quieter: the named tracks, or the whole song. With bars only their sections change.
export function levelActions(project: WishSong, { up, roles, track }: { up: boolean; roles: readonly WishRole[]; track?: number }, from?: number, to = from) {
  const next = (value: number, most: number) => Math.round(Math.min(most, Math.max(0, value * (up ? 118 : 82))));
  const tracks = project.tracks.flatMap((t, i) => !t.lock && (track ? i + 1 === track : roles.includes(trackRole(t) as WishRole)) ? [i + 1] : []);
  if (!tracks.length) return track || roles.length || from ? [] : [{ op: 'mix', track: 'master' as const, field: 'gain', value: next(project.master.vol, 135) }];
  const sections = from ? project.sections.filter(z => z.start < to! && z.start + z.bars >= from) : [];
  return tracks.flatMap((n): object[] => {
    const t = project.tracks[n - 1];
    return from ? sections.map(z => ({ op: 'automation', track: n, bar: z.start + 1, value: next(t.auto[z.start] ?? 1, 150) })) :
      [{ op: 'mix', track: n, field: 'gain', value: next(t.vol, 135) }];
  }).slice(0, 16);
}

// An effect on the named tracks. Without a name space goes to the tracks that keep the low end clean, the rest to the whole mix.
export function effectActions(project: WishSong, { effect, change, amount, roles, track }: Omit<Extract<ProducerJob, { op: 'effect' }>, 'op'>) {
  const space = effect === 'verb' || effect === 'delay', named = !!track || roles.length > 0;
  const fits = (t: WishSong['tracks'][number], i: number) => track ? i + 1 === track : named ? roles.includes(trackRole(t) as WishRole) :
    space && change === 'add' ? !['drums', 'bass'].includes(trackRole(t)) && t.notes.length > 0 : t.rack.some(f => f.id === effect && f.on);
  const strips = [...project.tracks.flatMap((t, i) => !t.lock && fits(t, i) ? [{ track: i + 1 as number | 'master', rack: t.rack }] : []),
    ...(!named && !(space && change === 'add') ? [{ track: 'master' as const, rack: project.master.rack }] : [])];
  return strips.flatMap(({ track, rack }): object[] => {
    const old = rack.find(f => f.id === effect && f.on), now = Math.round((old?.v ?? 0) * 100);
    if (!old && change !== 'add' && !(change === 'more' && (named || track === 'master'))) return [];
    const value = change === 'off' ? now : change === 'less' ? Math.max(5, now - 15) : old && change === 'more' ? Math.min(100, now + 15) : Math.max(amount, now);
    return [{ op: 'fx', track, effect, value, on: change !== 'off' }];
  }).slice(0, 12);
}

// Levels that usually work as a start, by what a track plays. A person decides after listening.
const usualLevels: Record<string, readonly [number, number]> = {
  drums: [88, 0], bass: [80, 0], chords: [58, -14], lead: [74, 8], atmosphere: [42, 0], percussion: [50, 22], recording: [90, 0],
};
export function balanceActions(project: WishSong) {
  const seen = new Map<string, number>();
  return project.tracks.flatMap((t, i) => {
    if (t.lock || t.mute || !t.notes.some(n => !n.muted)) return [];
    const role = trackRole(t), [gain, pan] = usualLevels[role], again = seen.get(role) ?? 0;
    seen.set(role, again + 1);
    // The second track of a role steps back and goes to the other side.
    const level = Math.max(30, gain - 10 * again), side = again % 2 ? -(pan || 18) : pan;
    return [
      { op: 'mix', track: i + 1, field: 'gain', value: level },
      { op: 'mix', track: i + 1, field: 'pan', value: role === 'bass' || role === 'drums' && !again ? 0 : side },
    ];
  }).slice(0, 16);
}
