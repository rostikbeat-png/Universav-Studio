import { bounceRange, delaysOf, graph, previewPart, schedule, stop, warm } from './audio.js';
import { tr } from './i18n.js';
import { commit, rec } from './io.js';
import { mastering } from './mastering.js';
import { $, colors, copy, icons } from './music.js';
import { MIX_PEAK, bars, busiestRange, faderDb, guessRole, headroomGain, mixAdvice, mixFaders, mixRack, ownRack,
  partPans, partPressure, partTone, removeDelay, roleSpace, styleGenre, toneBands, unit } from './offline-core.ts';
import { documentStore, editorNavigation } from './state.js';
import { modal, notify } from './ui.js';

// The Mix & Master window: which part is what, the automatic mix by the rules of auto-mix.ts, then the master.
// Everything is measured in the browser. Nothing changes before the user applies it.
const mixMaster = (() => {
  // The busiest place is enough: a whole song would take minutes to render several times.
  const RATE = 48000, PART_SECONDS = 20, MIX_SECONDS = 20;
  let step = 'parts', space = 'room', genre = null, projectId = null, busy = false, progress = null, ticket = 0,
    pending = null, applied = false;
  // Corrected roles. They belong to this session and not to the project file.
  const roles = new Map();
  const roleKey = (t, i) => i + '|' + t.name;
  const roleOf = (t, i) => roles.get(roleKey(t, i)) ?? guessRole(t);

  const project = () => documentStore.project;
  const usable = () => documentStore.active && editorNavigation.tab === 'studio' && rec?.state !== 'recording';
  const valid = s => s && usable() && project().id === s.id && documentStore.revision === s.rev && JSON.stringify(project()) === s.signature;
  const paint = () => $('masteringContent')?.refresh();
  function forget() { ticket++; pending = null; busy = false; progress = null; mastering.stop(); }

  function open(at = 'parts') {
    if (!documentStore.active || editorNavigation.tab !== 'studio') return;
    if (projectId !== project().id) { projectId = project().id; genre = null; roles.clear(); }
    step = at;
    applied = false;
    forget();
    mastering.reset();
    stop(false);
    modal(tr('Міксування й мастеринг'), '<studio-mix-master id="masteringContent" class="mm-window"></studio-mix-master>');
    $('modal').addEventListener('close', onClose);
  }
  // The dialog host is reused. A queued close may belong to the previous opening.
  function onClose() {
    const dialog = $('modal');
    if (dialog.open && $('masteringContent')) return;
    dialog.removeEventListener('close', onClose);
    forget();
    mastering.cancel();
    stop(false);
  }
  // A change of a choice makes the prepared result out of date.
  const change = set => value => { forget(); applied = false; set(value); paint(); };

  // Tracks that take part: with sound and not switched off. A locked track only gives its level.
  const active = t => !t.mute && t.vol > 0 && t.notes.some(n => !n.muted);
  function view() {
    const x = project();
    return {
      step, busy, progress, applied, space, genre:currentGenre(),
      parts:x.tracks.map((t, index) => ({ index, name:t.name, role:roleOf(t, index), color:colors[t.kind], icon:icons[t.kind],
        locked:!!t.lock, muted:!!t.mute, empty:!t.notes.length })),
      report:pending && valid(pending.s) ? pending.report : null,
    };
  }
  const currentGenre = () => genre ?? styleGenre(project().style);

  async function renderPart(x, index, [from, to]) {
    const delay = delaysOf(x, index, RATE, true).total,
      c = new OfflineAudioContext(2, Math.ceil((to - from) * unit(x) * RATE) + delay, RATE), g = graph(c, x, c.destination, index, true);
    schedule(c, x, g, from, to, 0, true, false, to);
    const b = await c.startRendering();
    removeDelay(b, delay);
    return b;
  }
  // Loudness, peak and balance of a sound. Null when there is nothing to hear.
  function signal(b) {
    try { return { ...mastering.metrics(b), bands:toneBands(b) }; }
    catch { return null; }
  }
  async function run() {
    if (busy || !usable()) return;
    forget();
    applied = false;
    const i = ticket, s = { id:project().id, rev:documentStore.revision, signature:JSON.stringify(project()) },
      x = copy(project()), genreNow = currentGenre(), length = bars(x), barSeconds = 16 * unit(x);
    // A solo is only for listening: the mix is made for all tracks that are switched on.
    for (const t of x.tracks) t.solo = false;
    const list = x.tracks.map((t, index) => ({ t, index, role:roleOf(t, index) })).filter(p => active(p.t));
    if (!list.some(p => !p.t.lock)) throw Error(tr('Немає доріжок для міксування: вони порожні, вимкнені або заблоковані.'));
    busy = true;
    progress = { done:0, total:list.length + 4 };
    stop(false);
    paint();
    const next = () => {
      if (i !== ticket || !valid(s)) throw Error(tr('Проєкт змінився. Повтори аналіз.'));
      progress.done++;
      paint();
    };
    try {
      await warm(x);
      // The tracks without master, with the fader open and in the middle. Their own effects stay.
      const bare = { ...x, tracks:[...x.tracks], master:{ vol:1, pan:0, cut:20000, rack:[] } };
      const voice = list.some(p => p.role === 'vocal');
      for (const p of list) {
        const range = busiestRange(p.t.notes, length, PART_SECONDS / barSeconds);
        p.own = ownRack(p.t.rack);
        if (p.t.lock) p.signal = signal(await renderPart(bare, p.index, range));
        else {
          const dry = p.own.map(f => f.id === 'verb' ? { ...f, on:false } : f);
          const measure = async rack => {
            bare.tracks[p.index] = { ...p.t, vol:1, pan:0, rack };
            return signal(await renderPart(bare, p.index, range));
          };
          p.source = await measure(dry);
          if (p.source) {
            p.tone = partTone(p.role, p.source, voice);
            p.pressure = partPressure(p.role, p.source);
            // The compressor of the browser also makes up the level, so the fader needs a second measurement.
            p.signal = await measure(mixRack(dry, p.tone, p.pressure, 0));
          }
        }
        next();
      }
      const heard = list.filter(p => p.signal), moved = heard.filter(p => !p.t.lock);
      if (!moved.length) throw Error(tr('Немає чутного сигналу для мастерингу.'));
      const faders = mixFaders(heard.map(p => ({ role:p.role, lufs:p.signal.lufs, locked:!!p.t.lock })), genreNow);
      const pans = partPans(moved.map(p => p.role));
      const after = copy(x);
      moved.forEach((p, k) => {
        p.pan = pans[k];
        p.vol = faders[heard.indexOf(p)];
        p.rack = mixRack(p.own, p.tone, p.pressure, roleSpace(p.role, space));
        Object.assign(after.tracks[p.index], { vol:p.vol, pan:p.pan, rack:p.rack });
      });
      const range = busiestRange(x.tracks.filter(active).flatMap(t => t.notes), length, MIX_SECONDS / barSeconds);
      // Peaks before the output stage: it would hide an overload.
      const open = async y => signal(await renderPart({ ...y, master:{ ...y.master, processing:undefined } }, -1, range));
      let peak = (await open(after))?.peak ?? MIX_PEAK;
      if (peak > MIX_PEAK) {
        // Only the faders that may move go down, the balance between them stays.
        const down = headroomGain(peak);
        for (const p of moved) after.tracks[p.index].vol = p.vol = Math.round(p.vol * down * 1000) / 1000;
        peak = (await open(after))?.peak ?? peak;
      }
      next();
      const beforePeak = (await open(x))?.peak ?? null;
      next();
      const sounds = [await bounceRange(x, ...range)];
      next();
      sounds.push(await bounceRange(after, ...range));
      const mixes = sounds.map(signal);
      if (!mixes[1]) throw Error(tr('Немає чутного сигналу для мастерингу.'));
      next();
      const m = mixes[1];
      const advice = mixAdvice({ scope:'mix', lufs:m.lufs, peak, crest:m.crest, low:m.low, mid:m.mid, high:m.high, tempo:null, projectBpm:x.bpm })
        .filter(a => !['quiet', 'loud', 'tight'].includes(a.id));
      pending = { s, sounds, mixes, moved:moved.map(({ index, vol, pan, rack }) => ({ index, vol, pan, rack })), report:{
        bars:[range[0] / 16 + 1, range[1] / 16], advice, locked:list.filter(p => p.t.lock).length,
        silent:list.filter(p => !p.signal).map(p => p.t.name),
        before:mixes[0] && { lufs:mixes[0].lufs, peak:beforePeak, crest:mixes[0].crest },
        after:{ lufs:m.lufs, peak, crest:m.crest },
        parts:moved.map(p => ({ index:p.index, name:p.t.name, role:p.role,
          volume:[faderDb(p.t.vol), faderDb(p.vol)], pan:[p.t.pan, p.pan], cut:p.tone.highpass, gains:p.tone.gains,
          reasons:p.tone.reasons, pressure:p.rack.some(f => f.id === 'comp' && f.auto) ? p.pressure : 0, space:roleSpace(p.role, space) })),
      } };
    } finally {
      if (i === ticket) { busy = false; progress = null; paint(); }
    }
  }
  function audition(after) {
    const m = pending;
    if (!m || !valid(m.s) || !m.mixes[after ? 1 : 0]) return;
    const own = after ? 1 : 0;
    mastering.listen(m.sounds[own], m.mixes[own].lufs, Math.min(...m.mixes.filter(Boolean).map(x => x.lufs)));
  }
  function apply() {
    const m = pending;
    if (!m || !valid(m.s)) return notify(tr('Проєкт змінився.'));
    forget();
    commit(tr('Автомікс'), () => {
      for (const { index, vol, pan, rack } of m.moved) Object.assign(project().tracks[index], { vol, pan, rack });
    });
    applied = true;
    paint();
  }
  // One part alone, from its busiest place.
  function hearPart(index) {
    const x = project(), only = { ...x, tracks:x.tracks.map((t, k) => ({ ...t, solo:false, mute:k !== index })) };
    previewPart(only, ...busiestRange(x.tracks[index].notes, bars(x), 4));
  }

  return { open, view, paint, run, apply, audition, hearPart, valid:() => !!pending && valid(pending.s), genre:currentGenre,
    cancel() { forget(); paint(); },
    setStep(value) { mastering.stop(); stop(false); step = value; paint(); },
    setRole(index, role) { roles.set(roleKey(project().tracks[index], index), role); change(() => {})(); },
    setSpace:change(value => { space = value; }),
    setGenre:value => { mastering.cancel(); change(v => { genre = v; })(value); } };
})();

export { mixMaster };
