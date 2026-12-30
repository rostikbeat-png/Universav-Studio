import { refreshProject } from './workspace.js';
import { localDesk } from './account.js';
import { audioTools } from './audio-tools.js';
import { bytes, decode, previewNode, previewPart, stop } from './audio.js';
import { coProducer } from './coproducer.js';
import { hearSound, stopSound } from './desk.js';
import { current, guard, sliceAudio } from './editor.js';
import { tr } from './i18n.js';
import { place } from './io.js';
import { $, avg, bank, copy, instruments, mode, pool, soundName, track } from './music.js';
import { adviceLimits, mixAdvice, pitch, signalAnalysis, soundFinder } from './offline-core.ts';
import { onlineSource, onlineState, searchOnlineSounds } from './online.js';
import { assign } from './panels.js';
import { txt } from './session.js';
import { browserState, documentStore, editorNavigation, editorSelection, editorSettings, hosted,
  viewport } from './state.js';
import { fail, focusTrack, notify } from './ui.js';

// CoProducer tools for sounds and audio: find a sound, work with a clip, measure.
// Algorithms live in core/sound-search.ts, core/mix-advice.ts and audio-tools.js.
const producerSounds = (() => {
  const SHOWN = 10, COMPARED = 60;
  const measures = new Map();
  let request = '', draft = '', result = null, searching = 0, heard = null, wanted = '', adding = false, note = null;
  let clipNote = null, instrument = 'piano', plan = null, working = false;
  let scope = 'mix', levels = null, levelsRev = null, measuring = false, levelsError = '';
  const refresh = () => document.querySelector('studio-producer')?.refresh();
  // Texts are kept as pairs, so a change of language translates them too.
  const say = pair => pair ? txt(...pair) : '';
  const problem = e => { const text = tr(e.message); return [text, text]; };

  function tools() {
    return [['find-sound', txt('Знайти звук', 'Find a sound')], ['clip-tools', txt('Обробити аудіокліп', 'Work with an audio clip')]];
  }

  // Length and brightness of a few candidates, only when a search needs them. The decoded audio is not kept.
  async function measure(ids) {
    for (const id of ids) {
      if (measures.has(id) || !bank[id]) continue;
      try {
        const c = new OfflineAudioContext(1, 1, 32000), b = await c.decodeAudioData(bytes(bank[id].audio).buffer);
        const start = 4096, a = new Float32Array(Math.min(b.length, 10 * b.sampleRate) + 4 * start);
        // Silence around the sound: the analysis window would fade out its attack.
        a.set(b.getChannelData(0).subarray(0, 10 * b.sampleRate), start);
        measures.set(id, { seconds:b.duration, brightness:signalAnalysis.spectrum(a, b.sampleRate).timbre?.centroidHz ?? null });
      } catch { measures.set(id, null); }
    }
  }
  async function find(text) {
    const ticket = ++searching;
    request = draft = text.trim().slice(0, 120);
    result = null;
    note = null;
    coProducer.setOutcome(null);
    if (!request) { searching = 0; note = ['Опишіть звук словами.', 'Describe the sound in words.']; return refresh(); }
    refresh();
    const asked = soundFinder.read(request), found = soundFinder.find(asked, Object.values(bank));
    let hits = found.hits, compared = 0;
    if (asked.qualities.length) {
      hits = hits.slice(0, COMPARED);
      await measure(hits.map(h => h.id));
      if (ticket !== searching) return;
      hits = soundFinder.order(hits, asked.qualities, measures);
      compared = hits.length;
    }
    hits = soundFinder.distinct(hits, bank).slice(0, SHOWN);
    await measure(hits.map(h => h.id));
    if (ticket !== searching) return;
    searching = 0;
    result = { hits, compared, total:found.hits.length, missing:found.missing, near:found.near,
      bright:asked.qualities.some(q => q === 'dark' || q === 'bright') };
    refresh();
  }
  function notes() {
    if (!result) return [];
    const { total, missing, near, compared } = result, list = [];
    const words = a => a.map(w => txt('«' + w + '»', '“' + w + '”')).join(', ');
    if (!total) list.push(txt('Нічого не підійшло. Спробуйте назву інструмента: бочка, піаніно, скрипка.', 'Nothing fits. Try the name of an instrument: kick, piano, violin.'));
    if (missing.length) list.push(txt('У бібліотеці немає або слово незнайоме: ', 'Not in the library, or an unknown word: ') + words(missing));
    if (near.length) list.push(txt('Точного запису немає: ', 'There is no exact recording of: ') + words(near) + txt('. Нижче найближчі звуки.', '. The closest sounds are below.') +
      (near.some(w => /808|саб|sub/.test(w)) ? txt(' Справжній бас 808 студія створює синтезатором.', ' The studio makes a real 808 bass with its synthesizer.') : ''));
    if (compared && compared < total) list.push(txt('Порівняно ' + compared + ' із ' + total + '. Уточніть інструмент.', 'Compared ' + compared + ' of ' + total + '. Name an instrument to narrow it down.'));
    return list;
  }
  async function hear(id) {
    if (heard?.id === id) return stopSound();
    wanted = id;
    note = null;
    try {
      await hearSound(id);
      const node = previewNode;
      if (wanted !== id || !node) return;
      const sound = heard = { id };
      node.addEventListener('ended', () => { if (heard === sound) { heard = null; refresh(); } }, { once:true });
    } catch (e) { note = problem(e); }
    refresh();
  }
  async function add(id, keysMode) {
    if (adding || !bank[id] || !guard()) return;
    const before = copy(documentStore.project), revision = documentStore.revision;
    adding = true;
    note = null;
    browserState.drawer = false;
    stopSound();
    try {
      if (keysMode) assign(id);
      else await place(id);
      if (documentStore.revision === revision + 1) coProducer.setOutcome(before);
    } catch (e) { coProducer.setOutcome(null, [tr(e.message)]); }
    finally { adding = false; refresh(); }
  }
  function finderView() {
    const t = current(), signed = hosted && !!localDesk.profile(), query = request ? soundFinder.read(request).online : '';
    return {
      request:draft, busy:!!searching, note:say(note), notes:notes(), done:!!result,
      count:result?.total ? txt(`Показано ${result.hits.length} із ${result.total}`, `Showing ${result.hits.length} of ${result.total}`) : '',
      target:txt('Кліп стане в такт ', 'The clip goes to bar ') + (editorNavigation.bar + 1),
      sampler:t.inst === 'sample' && !t.lock ? (editorSelection.track + 1) + ' · ' + t.name : '',
      cards:(result?.hits ?? []).filter(h => bank[h.id]).map(({ id, near }) => {
        const e = bank[id], m = measures.get(id);
        return { id, name:soundName(e), near, playing:heard?.id === id, loop:!!e.bpm,
          details:[tr(e.cat), e.n != null ? pitch(e.n) : '', e.bpm ? e.bpm + ' BPM' : '',
            m ? m.seconds.toFixed(2) + txt(' с', ' s') : txt('довжина невідома', 'length unknown'),
            result.bright && m?.brightness ? txt('центр спектра ≈', 'spectral centre ≈') + Math.round(m.brightness) + txt(' Гц', ' Hz') : ''].filter(Boolean).join(' · ') };
      }),
      online:signed ? { query, sent:onlineState().q, source:onlineSource } : null,
    };
  }
  function searchOnline() {
    const { online } = soundFinder.read(request);
    if (!online || !hosted || !localDesk.profile()) return;
    onlineState().draft = online;
    searchOnlineSounds(1, true);
  }

  const clips = () => documentStore.project.tracks.flatMap((t, i) => t.inst !== 'audio' ? [] : t.notes.map((n, j) => ({ n, i, j })).filter(c => bank[c.n.src]));
  const chosenClip = () => {
    const t = current(), n = t?.inst === 'audio' ? t.notes[editorSelection.clip] : null;
    return n && bank[n.src] ? n : null;
  };
  // Recorded instruments play the note with the nearest recording.
  const recorded = { piano:'Піаніно', organ:'Орган', bells:'Дзвони', harp:'Арфа', flute:'Флейта', trumpet:'Труба', violin:'Скрипка', strings:'Струнні', cello:'Віолончель', contrabass:'Контрабас' };
  const choices = () => [...Object.entries(recorded).map(([key, cat]) => [key, tr(cat)]), ['synth', instruments.synth], ['fm', instruments.fm]];
  function dress(layer, key) {
    layer.name = (choices().find(([id]) => id === key)[1] + ' · ' + current().name).slice(0, 60);
    if (!Object.hasOwn(recorded, key)) {
      layer.inst = key;
      if (key === 'synth') Object.assign(layer, { wave:'triangle', second:'sine', detune:6 });
      return layer;
    }
    const middle = avg(layer.notes.map(n => n.n));
    layer.inst = 'sample';
    layer.release = .36;
    if (key === 'piano') Object.assign(layer, { sample:'v284', soundProfile:'upright-multisample' });
    else layer.sample = pool(recorded[key]).reduce((best, e) => Math.abs(e.n - middle) < Math.abs(best.n - middle) ? e : best).id;
    return layer;
  }
  function forget() {
    if (plan) audioTools.cancel(plan.id);
    plan = null;
  }
  function chooseClip(value) {
    const [i, j] = value.split(':').map(Number), n = documentStore.project.tracks[i]?.notes[j];
    if (!n) return;
    forget();
    clipNote = null;
    focusTrack(i, Math.floor(n.s / 16), j);
  }
  function chooseInstrument(key) {
    if (choices().some(([id]) => id === key)) instrument = key;
    refresh();
  }
  async function prepare() {
    if (working) return;
    forget();
    working = true;
    clipNote = null;
    coProducer.setOutcome(null);
    refresh();
    try { plan = await audioTools.preview({ operation:'pitch-to-midi' }); }
    catch (e) { clipNote = problem(e); }
    finally { working = false; refresh(); }
  }
  // Plays a copy of the project where only the new track sounds.
  function hearInstrument() {
    if (!plan) return;
    const x = copy(documentStore.project), layer = dress({ ...track(3, '', 'synth'), notes:copy(plan.notes) }, instrument);
    x.tracks.forEach(t => { t.solo = false; });
    layer.solo = true;
    x.tracks.push(layer);
    const from = Math.min(...layer.notes.map(n => n.s)), to = Math.max(...layer.notes.map(n => n.s + n.d));
    previewPart(x, from, to);
  }
  async function useInstrumentPlan() {
    if (!plan || working) return;
    const { id } = plan, key = instrument, before = copy(documentStore.project);
    working = true;
    stop();
    refresh();
    try {
      await audioTools.apply(id, layer => dress(layer, key));
      coProducer.setOutcome(before);
    } catch (e) { coProducer.setOutcome(null, [tr(e.message)]); }
    finally { plan = null; working = false; refresh(); }
  }
  function rejectInstrument() {
    stop();
    forget();
    clipNote = ['Відхилено без змін.', 'Rejected. Nothing was changed.'];
    refresh();
  }
  // Opens the existing slicer of the editor. A clip with a whole number of beats is cut on beats, another one on its hits.
  async function slice() {
    const n = chosenClip();
    if (!n) return;
    const e = bank[n.src], beats = (await decode(n.src)).duration * (e.bpm || documentStore.project.bpm) / 60, count = Math.round(beats);
    if (chosenClip() !== n) return;
    const even = count >= 2 && count <= 32 && Math.abs(beats - count) < .06;
    editorNavigation.pane = 'audio';
    editorSettings.masterEdit = false;
    viewport.mobileOpen = false;
    if (editorNavigation.panelState === 'top') editorNavigation.panelState = 'both';
    refreshProject();
    await sliceAudio(even ? count : 0);
    const box = $('pads')?.closest('details');
    if (box) { box.open = true; box.scrollIntoView({ block:'nearest' }); }
    clipNote = even ? [`Поділено на долі: ${count}. Натискайте педи внизу, потім «Зібрати на новій доріжці».`, `Cut into beats: ${count}. Press the pads below, then “Assemble on new track”.`] :
      ['Довжина не кратна долі, тому поділено за атаками. Натискайте педи внизу, потім «Зібрати на новій доріжці».', 'The length is not a whole number of beats, so it is cut on hits. Press the pads below, then “Assemble on new track”.'];
    notify(say(clipNote));
    refresh();
  }
  function clipView() {
    const n = chosenClip();
    return {
      clips:clips().map(({ n:c, i, j }) => [i + ':' + j, (i + 1) + ' · ' + soundName(bank[c.src]) + tr(' · такт ') + (Math.floor(c.s / 16) + 1)]),
      clip:n ? editorSelection.track + ':' + editorSelection.clip : '',
      locked:!!current().lock, imported:!!n?.src.startsWith('u'),
      instruments:choices(), instrument, busy:working, note:say(clipNote),
      plan:plan ? { count:plan.notes.length, confidence:Math.round(plan.confidence * 100), warnings:plan.warnings,
        notes:plan.notes.map(a => pitch(a.n) + ' · ' + tr('такт') + ' ' + (a.s / 16 + 1).toFixed(2)).join('\n') } : null,
    };
  }

  async function run(value) {
    if (measuring || !['clip', 'track', 'mix'].includes(value)) return;
    scope = value;
    measuring = true;
    levels = null;
    levelsError = '';
    refresh();
    try {
      levels = await audioTools.measure({ scope });
      levelsRev = [documentStore.project.id, documentStore.revision].join();
    } catch (e) { levelsError = e.message; }
    finally { measuring = false; refresh(); }
  }
  const number = (value, digits = 1) => (value > 0 ? '+' : '') + value.toFixed(digits).replace('-', '−');
  // Heuristic scores below adviceLimits.sure are called weak, never facts.
  const trust = score => Math.round(score * 100) + '%' + (score < adviceLimits.sure ? txt(' · слабка оцінка', ' · weak estimate') : '');
  function advice(m) {
    const part = m.scope !== 'mix', solo = part ? txt(' Для баса чи бочки це звично.', ' This is usual for a bass or a kick.') : '';
    return mixAdvice(m).map(({ id, value, limit }) => ({
      silent:() => txt('Сигналу немає: тиша.', 'There is no signal: silence.'),
      over:() => txt(`Пік ${number(value)} dBFS вищий за 0: зменште гучність хоча б на ${(value + 1).toFixed(1)} дБ, інакше сигнал зріжеться.`,
        `The peak of ${number(value)} dBFS is above 0: lower the level by at least ${(value + 1).toFixed(1)} dB, or the signal is cut off.`),
      low:() => txt(`Низьких частот багато порівняно з рештою: ${value.toFixed(0)}%, межа ${limit}%.`, `There is a lot of low end compared to the rest: ${value.toFixed(0)}%, the limit is ${limit}%.`) + solo,
      high:() => txt(`Високих частот багато порівняно з рештою: ${value.toFixed(0)}%, межа ${limit}%.`, `There is a lot of high end compared to the rest: ${value.toFixed(0)}%, the limit is ${limit}%.`) +
        (part ? txt(' Для тарілок і шейкерів це звично.', ' This is usual for cymbals and shakers.') : ''),
      dull:() => txt(`Високих частот мало: ${value.toFixed(1)}%, межа ${limit}%. Мікс може звучати глухо.`, `There is little high end: ${value.toFixed(1)}%, the limit is ${limit}%. The mix may sound dull.`),
      squashed:() => txt(`Різниця між піком і середнім рівнем ${value.toFixed(1)} дБ, менше ${limit} дБ: мікс сильно стиснутий.`, `The peak is only ${value.toFixed(1)} dB above the average level, less than ${limit} dB: the mix is heavily compressed.`),
      loud:() => txt(`Гучність ${number(value)} LUFS вища за ${number(limit, 0)}: стримінги зроблять мікс тихішим, їхня ціль близько −14.`, `The loudness of ${number(value)} LUFS is above ${number(limit, 0)}: streaming services will turn the mix down, they aim at about −14.`),
      quiet:() => txt(`Гучність ${number(value)} LUFS нижча за ${number(limit, 0)}: до цілі стримінгу −14 бракує ${(-14 - value).toFixed(0)} дБ.`, `The loudness of ${number(value)} LUFS is below ${number(limit, 0)}: it is ${(-14 - value).toFixed(0)} dB under the streaming target of −14.`),
      tempo:() => txt(`Темп кліпу схожий на ${value.toFixed(0)} BPM (оцінка), у проєкті ${limit}. Перевірте на слух.`, `The clip seems to be at ${value.toFixed(0)} BPM (an estimate), the project is at ${limit}. Check it by ear.`),
      tight:() => txt(`Пік ${number(value)} dBFS: до 0 лишилося менше 1 дБ.`, `The peak is ${number(value)} dBFS: less than 1 dB is left before 0.`),
      short:() => txt('Гучність і баланс не виміряно: потрібні хоча б 0,4 с чутного звуку.', 'Loudness and balance were not measured: at least 0.4 s of audible sound is needed.'),
      peakOk:() => txt(`Пік ${number(value)} dBFS: перевантаження немає.`, `The peak is ${number(value)} dBFS: there is no overload.`),
      balanceOk:() => txt(`Низькі частоти займають ${value.toFixed(0)}%, у межах правила (до ${limit}%).`, `Low end takes ${value.toFixed(0)}%, within the rule (up to ${limit}%).`),
    })[id]());
  }
  function levelsView() {
    const unknown = txt('не визначено', 'unavailable'), m = levels, n = chosenClip(), part = m && m.duration > m.estimated + 1 ? txt(` (за першими ${m.estimated} с)`, ` (first ${m.estimated} s)`) : '';
    return {
      scope, busy:measuring, error:levelsError ? tr(levelsError) : '',
      scopes:[['mix', txt('Увесь мікс', 'Whole mix')], ['track', tr('Доріжка') + ' ' + (editorSelection.track + 1) + ' · ' + current().name],
        ['clip', n ? txt('Кліп · ', 'Clip · ') + soundName(bank[n.src]) : txt('Кліп · не вибрано', 'Clip · not selected')]],
      report:!m ? null : {
        name:m.scope === 'mix' ? txt('Увесь мікс', 'Whole mix') : m.name, stale:levelsRev !== [documentStore.project.id, documentStore.revision].join(),
        items:[
          [txt('Гучність', 'Loudness'), m.lufs === null ? unknown : number(m.lufs) + ' LUFS'],
          [m.scope === 'clip' ? txt('Пік семплів', 'Sample peak') : txt('Пік семплів до захисту виходу', 'Sample peak before output protection'), m.peak === null ? unknown : number(m.peak) + ' dBFS'],
          [txt('Низькі / середні / високі', 'Low / mid / high'), m.low === null ? unknown : [m.low, m.mid, m.high].map(v => v.toFixed(0) + '%').join(' / ')],
          [txt('Темп, оцінка', 'Tempo, estimate') + part, m.tempo ? '≈ ' + m.tempo.bpm + ' BPM · ' + trust(m.tempo.confidence) : unknown],
          [txt('Тональність, оцінка', 'Key, estimate') + part, m.key ? '≈ ' + m.key.name + ' ' + mode({ mode:m.key.mode }) + ' · ' + trust(m.key.confidence) : unknown],
        ],
        advice:advice(m), warnings:m.warnings,
      },
    };
  }

  return {
    refresh, tools,
    actions: {
      finderView, clipView, levelsView, chooseClip, chooseInstrument, hearInstrument, rejectInstrument, searchOnlineFound:searchOnline,
      draftSound(text) { draft = text; },
      findSounds: text => find(text).catch(fail),
      hearFound: id => hear(id).catch(fail),
      addFound: (id, keysMode) => add(id, keysMode).catch(fail),
      prepareInstrument: () => prepare().catch(fail),
      applyInstrument: () => useInstrumentPlan().catch(fail),
      sliceClip: () => slice().catch(fail),
      measureLevels: value => run(value).catch(fail),
    },
  };
})();

export { producerSounds };
