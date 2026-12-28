// Finds library sounds by a short description in Ukrainian or English.
// Everything it says about a sound comes from its category, name, root note, tempo, or a measurement of the audio.
export interface SoundEntry {
  id: string; cat: string; name: string;
  n?: number | null; bpm?: number; path?: string; tags?: string; parts?: string[];
}
export interface SoundMeasure { seconds: number; brightness: number | null }
export type SoundQuality = 'dark' | 'bright' | 'short' | 'long';
// A place to look: a category, "=name" for a word in the file name, or both. A higher weight is a closer match.
type SoundPlace = [string, number];
interface SoundConcept {
  id: string;
  // Alternatives. "~" allows Ukrainian endings, "+" joins the words of one phrase.
  words: string;
  places?: SoundPlace[];
  // The library has no such recording. The places are the closest sounds.
  near?: boolean;
  // Used only when the request names no other sound: "малий" is a snare, but also "small".
  weak?: boolean;
  online?: string;
}
interface SoundTerm { word: string; concept?: SoundConcept; note?: number }
export interface SoundRequest {
  kinds: SoundTerm[];
  details: SoundTerm[];
  qualities: SoundQuality[];
  tempo: number | null;
  online: string;
}
export interface SoundHit { id: string; score: number; near: boolean }
export interface SoundFind {
  hits: SoundHit[];
  // Words of the request without a match, and words answered with the closest sounds.
  missing: string[];
  near: string[];
}

export const soundFinder = (() => {
  const kinds: SoundConcept[] = [
    { id: 'kick', words: 'бас+барабан~ бас+бочк~ kick+drum bass+drum бочк~ бочок кік~ kick kickdrum bassdrum', places: [['Бочка', 3]], online: 'kick' },
    { id: 'snare', words: 'малий+барабан~ малого+барабан~ snare+drum снейр~ снер~ snare', places: [['Малий', 3]], online: 'snare' },
    { id: 'small', words: 'малий малого малому малим', places: [['Малий', 3]], weak: true, online: 'snare' },
    { id: 'clap', words: 'hand+clap клеп~ хлопок хлопк~ сплеск~ clap handclap', places: [['=slapstick', 3], ['=rimshot', 2]], near: true, online: 'clap' },
    { id: 'hat', words: 'хай+хет~ хай+хэт~ hi+hat хайхет~ хет~ hat hihat', places: [['=cabasa', 3], ['=hitstick', 3], ['Метал=muted', 2]], near: true, online: 'hihat' },
    { id: 'cymbal', words: 'тарілк~ тарілок cymbal', places: [['=cymb', 3], ['=susp', 3], ['=crash', 3]], online: 'cymbal' },
    { id: 'crash', words: 'креш~ краш~ crash', places: [['=crash', 3], ['=cymb', 2]], online: 'cymbal' },
    { id: 'shaker', words: 'шейкер~ shaker', places: [['=shake', 3], ['=shaker', 3], ['=maraca', 3], ['Шейкер', 1]], online: 'shaker' },
    { id: 'maraca', words: 'маракас~ maraca', places: [['=maraca', 3]], online: 'shaker' },
    { id: 'tambourine', words: 'бубон бубн~ тамбурин~ tambourine', places: [['=tambourine', 3], ['=tamb', 3]], online: 'tambourine' },
    { id: 'tom', words: 'том томи томів томами tom tomtom', places: [['=tenor', 3], ['=rtomtom', 3], ['=rtomtomframe', 3]], online: 'tom' },
    { id: 'conga', words: 'конг~ conga', places: [['=conga', 3]], online: 'conga' },
    { id: 'bongo', words: 'бонг~ бонго bongo', places: [['=bongo', 3], ['=conga', 2]], online: 'bongo' },
    { id: 'cowbell', words: 'cow+bell ковбел~ cowbell', places: [['=cowbell', 3], ['=agogo', 2]], online: 'cowbell' },
    { id: 'triangle', words: 'трикутник~ triangle', places: [['=triangle', 3]], online: 'triangle' },
    { id: 'gong', words: 'гонг~ gong', places: [['=gong', 3]], online: 'gong' },
    { id: 'claves', words: 'клавес~ claves', places: [['=claves', 3]], online: 'claves' },
    { id: 'guiro', words: 'гуїро гуіро guiro', places: [['=guiro', 3]], online: 'guiro' },
    { id: 'wood', words: 'wood+block log+drum slit+drum деревян~ дерево wood wooden woodblock', places: [['=wood', 3], ['=slitdrum', 3], ['=claves', 2]], online: 'woodblock' },
    { id: 'glass', words: 'скло скла склом склян~ glass', places: [['=glass', 3]], online: 'glass' },
    { id: 'metal', words: 'метал~ металев~ metal metallic', places: [['Метал', 3], ['=metal', 3]], online: 'bell' },
    { id: 'percussion', words: 'перкусі~ перкусійн~ percussion perc', places: [['Перкусія', 3], ['Шейкер', 2], ['Метал', 1]], online: 'percussion' },
    { id: 'rhythm-loop', words: 'ритм+луп~ барабанн~+луп~ drum+loop beat+loop', places: [['Ритм-луп', 3]] },
    { id: 'melody-loop', words: 'мелодійн~+луп~ мелодичн~+луп~ melody+loop melodic+loop', places: [['Мелодичний луп', 3]] },
    { id: 'loop', words: 'луп~ петл~ loop', places: [['Ритм-луп', 3], ['Мелодичний луп', 3]] },
    { id: 'transition', words: 'перехід переход~ райзер~ transition riser', places: [['Перехід', 3]] },
    { id: 'drums', words: 'барабан~ барабанн~ ударн~ drum', places: [['Бочка', 3], ['Малий', 3], ['Перкусія', 3], ['Метал', 2], ['Шейкер', 2]], online: 'drum' },
    { id: 'bells', words: 'sleigh+bell дзвін дзвон~ дзвіночок дзвіночк~ бубонц~ бубенц~ bell chime', places: [['Дзвони', 3], ['=sleighbell', 2], ['=bell', 2]], online: 'bell' },
    { id: 'glockenspiel', words: 'глокеншпіл~ glockenspiel glock', places: [['=glock', 3]], online: 'glockenspiel' },
    { id: 'marimba', words: 'маримб~ марімб~ marimba', places: [['=marimba', 3]], online: 'marimba' },
    { id: 'xylophone', words: 'ксилофон~ xylophone xylo', places: [['=xylo', 3]], online: 'xylophone' },
    { id: 'piano', words: 'піаніно фортепіано фортепян~ рояль роял~ piano', places: [['Піаніно', 3]], online: 'piano' },
    { id: 'keys', words: 'клавіш~ клавішн~ keys keyboard', places: [['Піаніно', 3], ['Орган', 3]], online: 'piano' },
    { id: 'organ', words: 'орган~ organ', places: [['Орган', 3]], online: 'organ' },
    { id: '808', words: '808+бас~ 808+bass саб+бас~ sub+bass 808 саб~ sub', places: [['Контрабас', 3]], near: true, online: 'bass' },
    { id: 'contrabass', words: 'double+bass контрабас~ contrabass', places: [['Контрабас', 3]], online: 'bass' },
    { id: 'bass', words: 'бас~ басов~ bass', places: [['Контрабас', 3]], online: 'bass' },
    { id: 'violin', words: 'скрипк~ скрипок violin', places: [['Скрипка', 3], ['Струнні', 2]], online: 'violin' },
    { id: 'cello', words: 'віолончел~ cello', places: [['Віолончель', 3]], online: 'cello' },
    { id: 'strings', words: 'струнн~ струн~ strings string', places: [['Струнні', 3], ['Скрипка', 2], ['Віолончель', 2], ['Контрабас', 1]], online: 'strings' },
    { id: 'harp', words: 'арф~ harp', places: [['Арфа', 3]], online: 'harp' },
    { id: 'flute', words: 'флейт~ flute', places: [['Флейта', 3]], online: 'flute' },
    { id: 'trumpet', words: 'труб~ trumpet', places: [['Труба', 3]], online: 'trumpet' },
    { id: 'brass', words: 'мідн~ brass', places: [['Труба', 3]], online: 'trumpet' },
    { id: 'wind', words: 'духов~ woodwind', places: [['Флейта', 3], ['Труба', 3]], online: 'winds' },
    { id: 'pad', words: 'пад~ підкладк~ атмосфер~ атмосферн~ ембієнт~ pad atmosphere atmospheric ambient', places: [['=vib', 3], ['Орган', 3]], near: true, online: 'strings' },
    { id: 'melody', words: 'мелоді~ мелодійн~ мелодичн~ melody melodic lead', places: [['Флейта', 3], ['Скрипка', 3], ['Піаніно', 3], ['Дзвони', 3], ['Арфа', 3]] },
    { id: 'effect', words: 'sound+effect ефект~ fx sfx effect', places: [['Ефекти', 3], ['=fx', 2]], online: 'fx' },
    // Known words without a recording: say so instead of showing something else.
    { id: 'guitar', words: 'бас+гітар~ bass+guitar гітар~ guitar', online: 'guitar' },
    { id: 'voice', words: 'вокал~ голос~ хор~ vocal voice choir' },
    { id: 'saxophone', words: 'саксофон~ saxophone sax', online: 'saxophone' },
    { id: 'clarinet', words: 'кларнет~ clarinet', online: 'clarinet' },
    { id: 'synth', words: 'синт~ синтезатор~ synth synthesizer', online: 'synth' },
    { id: 'noise', words: 'шум~ noise', online: 'noise' },
    { id: 'drum-and-bass', words: 'drum+and+bass драм+енд+бейс' },
  ];
  const details: SoundConcept[] = [
    { id: 'rimshot', words: 'rim+shot рімшот~ rimshot', places: [['=rimshot', 1], ['=rim', 1]] },
    { id: 'pizzicato', words: 'піцикато pizzicato pizz щипк~ щипков~ pluck plucked', places: [['=pizz', 1]] },
    { id: 'staccato', words: 'стакато стаккато уривчаст~ staccato stac spiccato spic', places: [['=stac', 1], ['=spic', 1]] },
    { id: 'vibrato', words: 'вібрато vibrato', places: [['=vib', 1]] },
    { id: 'roll', words: 'дріб дробу тремоло roll tremolo', places: [['=roll', 1]] },
    { id: 'muted', words: 'приглушен~ заглушен~ muted mute', places: [['=muted', 1]] },
    { id: 'soft', words: 'тих~ мяк~ ніжн~ soft quiet gentle', places: [['=p', 1], ['=pp', 1], ['=ppp', 1], ['=pppp', 1], ['=quiet', 1], ['=quietest', 1], ['=softmall', 1]] },
    { id: 'hard', words: 'гучн~ сильн~ потужн~ різк~ loud hard strong powerful', places: [['=f', 1], ['=ff', 1], ['=fff', 1], ['=loud', 1], ['=hard', 1]] },
  ];
  const qualities: Record<SoundQuality, string> = {
    dark: 'темн~ темніш~ глух~ низьк~ нижч~ глибок~ dark darker dull low deep',
    bright: 'яскрав~ яскравіш~ світл~ дзвінк~ висок~ вищ~ bright brighter high',
    short: 'коротк~ коротш~ short shorter',
    long: 'довг~ довш~ тривал~ long longer sustained',
  };
  const filler = new Set(('і й та або з із зі для до на в у мені нам треба потрібен потрібна потрібно потрібні хочу знайди знайти дай покажи ' +
    'додай якийсь якийсь-то щось звук звуки звуків звуку семпл семпли семплів інструмент дуже більш трохи мій моя моє ' +
    'a an the and or of for with to in me i my please find show give need want some something sound sounds sample samples instrument very more bit').split(' '));
  // Closed list, so that "поп" is not found in "попередньому" and "пад" not in "падає".
  const endings = new Set(('а я у ю о е є и і ї ь й ом ем єм ою ею єю ів їв ам ям ами ями ах ях ові еві єві ' +
    'ий ій ого ього ому ьому им ім их іх ими іми ої ую юю').split(' '));

  const tokens = (text: string) => text.normalize('NFC').toLowerCase().replace(/['’ʼ`]/g, '')
    .match(/[a-z]+[#♯♭]?\d*|[а-яґєії]+|\d+/g) ?? [];
  // "tenorH_mf_2" has the words tenor, h and mf. Numbers and the words of the archive are not names.
  const nameTokens = (text: string) => text.replace(/\bvar(?:Wood|Metal)\b/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-zа-яґєії]+/g) ?? [];
  const service = new Set('vsco misc miscellania raw wav rr sum main far v r various percussion'.split(' '));

  function same(token: string, word: string) {
    if (word.endsWith('~')) {
      const stem = word.slice(0, -1);
      return token === stem || (token.startsWith(stem) && endings.has(token.slice(stem.length)));
    }
    return token === word || (/^[a-z]{3,}$/.test(word) && (token === word + 's' || token === word + 'es'));
  }
  // Longer phrases first, so that "bass drum" is a kick and not a bass.
  const phrases = (list: SoundConcept[]) => list.flatMap(concept =>
    concept.words.split(' ').map(words => ({ concept, words: words.split('+') })));
  const vocabulary = [...phrases(kinds), ...phrases(details)].sort((a, b) => b.words.length - a.words.length);

  function terms(words: string[]) {
    const found: SoundTerm[] = [], rest: string[] = [];
    for (let i = 0; i < words.length;) {
      const hit = vocabulary.find(v => v.words.every((word, k) => i + k < words.length && same(words[i + k], word)));
      if (hit) found.push({ word: words.slice(i, i + hit.words.length).join(' '), concept: hit.concept });
      else rest.push(words[i]);
      i += hit?.words.length ?? 1;
    }
    return { found, rest };
  }
  function noteOf(word: string) {
    const m = /^([a-g])([#♯b♭]?)(\d)$/.exec(word);
    if (!m) return null;
    const step = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1] as 'c'];
    return 12 * (Number(m[3]) + 1) + step + (/[#♯]/.test(m[2]) ? 1 : m[2] ? -1 : 0);
  }

  function read(text: string): SoundRequest {
    let tempo: number | null = null;
    const plain = text.toLowerCase().replace(/(?<![\p{L}\d])(?:(\d{2,3})\s*(?:bpm|бпм|уд(?:\/хв)?)|(?:bpm|бпм|темп|tempo)\s*(\d{2,3}))(?![\p{L}\d])/gu, (all, a, b) => {
      const value = Number(a ?? b);
      if (value < 40 || value > 260) return all;
      tempo = value;
      return ' ';
    });
    const { found, rest } = terms(tokens(plain));
    const wanted: SoundQuality[] = [], detail: SoundTerm[] = [];
    let named = found.filter(t => kinds.includes(t.concept!));
    if (named.some(t => !t.concept!.weak)) named = named.filter(t => !t.concept!.weak);
    named = named.filter((t, i) => named.findIndex(a => a.concept === t.concept) === i);
    detail.push(...found.filter(t => details.includes(t.concept!)));
    for (const word of rest) {
      const quality = (Object.keys(qualities) as SoundQuality[]).find(key => qualities[key].split(' ').some(w => same(word, w)));
      if (quality) { if (!wanted.includes(quality)) wanted.push(quality); continue; }
      if (filler.has(word) || /^\D$/.test(word)) continue;
      const note = noteOf(word);
      if (note !== null) detail.push({ word: word.toUpperCase(), note });
      else if (tempo === null && /^\d{2,3}$/.test(word) && +word >= 40 && +word <= 260 && named.some(t => /loop/.test(t.concept!.id))) tempo = +word;
      else detail.push({ word });
    }
    const latin = detail.filter(t => !t.concept && t.note === undefined && /^[a-z]{3,}$/.test(t.word)).map(t => t.word);
    return { kinds: named, details: detail, qualities: wanted, tempo, online: named.find(t => t.concept!.online)?.concept!.online ?? latin.slice(0, 3).join(' ') };
  }

  // "гітари" and "гітара" are one word. Short words must be equal.
  function root(word: string) {
    for (let k = Math.max(4, word.length - 3); k < word.length; k++)
      if (endings.has(word.slice(k))) return word.slice(0, k);
    return word;
  }
  function describe(e: SoundEntry) {
    const own = !e.path && !e.parts;
    const text = own ? [e.name, e.tags ?? ''].join(' ') : e.name;
    const names = new Set(nameTokens([text, own ? '' : e.path ?? ''].join(' ')).filter(w => !service.has(w)));
    // The user's own sounds have no category, only a name and tags. They are read like a request.
    const concepts = new Set(own ? terms(tokens(text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '))).found.map(t => t.concept!.id) : []);
    return { names, roots: new Set([...names].map(root)), concepts };
  }

  function find(request: SoundRequest, sounds: readonly SoundEntry[]): SoundFind {
    const { kinds: wanted, details: extra, tempo } = request;
    const used = new Set<SoundTerm>(), hits: (SoundHit & { cat: string })[] = [];
    const nothing = !wanted.length && !extra.length && tempo === null;
    for (const e of sounds) {
      const { names, roots, concepts } = describe(e);
      const weigh = (term: SoundTerm) => {
        if (term.note !== undefined) return e.n === term.note ? 1 : 0;
        if (!term.concept) return names.has(term.word) || (term.word.length > 3 && roots.has(root(term.word))) ? 1 : 0;
        if (concepts.has(term.concept.id)) return 3;
        return Math.max(0, ...(term.concept.places ?? []).map(([place, weight]) => {
          const [cat, name] = place.split('=');
          return (!cat || e.cat === cat) && (!name || names.has(name)) ? weight : 0;
        }));
      };
      let score = 0, near = false;
      for (const term of wanted) {
        const weight = weigh(term);
        if (!weight) continue;
        used.add(term);
        if (weight * 100 > score) {
          score = weight * 100;
          near = !!term.concept!.near && !concepts.has(term.concept!.id);
        }
      }
      if (wanted.length && !score) continue;
      let matched = 0;
      for (const term of extra) if (weigh(term)) { matched += 30; used.add(term); }
      // Without a named instrument the other words choose the sounds. Tempo alone means loops.
      if (!wanted.length && extra.length && !matched) continue;
      if (!wanted.length && !extra.length && tempo !== null && !e.bpm) continue;
      score += matched;
      if (tempo !== null && e.bpm) score += 60 - Math.min(59, Math.abs(e.bpm - tempo));
      if (nothing && !request.qualities.length) continue;
      hits.push({ id: e.id, score, near, cat: e.cat });
    }
    return {
      hits: spread(hits).map(({ id, score, near }) => ({ id, score, near })),
      missing: [...[...wanted, ...extra].filter(t => !used.has(t)).map(t => t.word),
        // Only loops have a tempo. Single sounds are shown, but the tempo is not promised.
        ...(tempo !== null && !sounds.some(e => e.bpm && hits.some(hit => hit.id === e.id)) ? [tempo + ' BPM'] : [])],
      near: wanted.filter(t => t.concept!.near && used.has(t)).map(t => t.word),
    };
  }
  // The best first. Equal sounds take turns by category, then keep the order of the library.
  function spread<T extends SoundHit & { cat: string }>(hits: T[]) {
    const turns = new Map<string, number>();
    return hits.map((hit, index) => {
      const key = hit.score + '|' + hit.cat, turn = turns.get(key) ?? 0;
      turns.set(key, turn + 1);
      return { hit, index, turn };
    }).sort((a, b) => b.hit.score - a.hit.score || a.turn - b.turn || a.index - b.index).map(row => row.hit);
  }

  // Dark, bright, short and long compare measured sounds with each other. A sound without a measurement comes last.
  function order(hits: readonly SoundHit[], wanted: readonly SoundQuality[], measures: ReadonlyMap<string, SoundMeasure>) {
    if (!wanted.length) return [...hits];
    const rank = new Map(hits.map(hit => [hit.id, 0]));
    for (const quality of wanted) {
      const value = (hit: SoundHit) => {
        const m = measures.get(hit.id);
        return (quality === 'dark' || quality === 'bright' ? m?.brightness : m?.seconds) ?? null;
      };
      const sign = quality === 'dark' || quality === 'short' ? 1 : -1;
      const known = hits.filter(hit => value(hit) !== null).sort((a, b) => sign * (value(a)! - value(b)!));
      for (const hit of hits) rank.set(hit.id, rank.get(hit.id)! + (value(hit) === null ? hits.length * 2 : known.indexOf(hit)));
    }
    return hits.map((hit, index) => ({ hit, index }))
      .sort((a, b) => b.hit.score - a.hit.score || rank.get(a.hit.id)! - rank.get(b.hit.id)! || a.index - b.index).map(row => row.hit);
  }
  // Takes of one hit sound almost alike, so every other sound of the same score goes before a second take.
  function distinct(hits: readonly SoundHit[], sounds: Readonly<Record<string, SoundEntry>>) {
    const seen = new Set<string>();
    return hits.map((hit, index) => {
      const e = sounds[hit.id];
      if (!e?.path) return { hit, index, repeat: 0 };
      const name = e.name.replace(/[_-]rr\d+/i, ''), take = e.cat + '|' + (e.n == null ? name.replace(/[_-]?\d+$/, '') : name);
      const repeat = seen.has(take) ? 1 : 0;
      seen.add(take);
      return { hit, index, repeat };
    }).sort((a, b) => b.hit.score - a.hit.score || a.repeat - b.repeat || a.index - b.index).map(row => row.hit);
  }
  return { read, find, order, distinct };
})();
