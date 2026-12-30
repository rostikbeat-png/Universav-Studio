import { bounceRange, context, silencePreview, stop } from './audio.js';
import { channel } from './editor.js';
import { tr } from './i18n.js';
import { commit, rec } from './io.js';
import { $, copy } from './music.js';
import { bars, masteringMetrics, unit } from './offline-core.ts';
import { documentStore, editorNavigation, editorSelection, editorSettings } from './state.js';
import { fail, modal, notify } from './ui.js';

// A/B of the two limiter algorithms on a short part of the project, before the user decides.
// A is the hard clip that older projects were made with, B is the look-ahead limiter.
const limiterCompare = (() => {
  const SECONDS = 20;
  let state = null, ticket = 0, playback = null;
  const valid = s => !!s && documentStore.active && documentStore.project === s.project && documentStore.revision === s.revision;
  function silence() {
    playback?.sources.forEach(source => { try { source.stop(); } catch {} });
    playback = null;
  }
  function close() { ticket++; silence(); state = null; }
  function variant(s, smooth) {
    const x = copy(s.project), f = (s.master ? x.master : x.tracks[s.track]).rack[s.index];
    f.on = true;
    if (smooth) f.smooth = true; else delete f.smooth;
    return x;
  }
  async function open(index) {
    const f = channel().rack[index];
    if (f?.id !== 'limit' || rec?.state === 'recording') return;
    stop(false);
    close();
    const s = { project:documentStore.project, revision:documentStore.revision, master:editorSettings.masterEdit,
      track:editorSelection.track, index, smooth:!!f.smooth, from:editorNavigation.bar * 16 };
    s.to = Math.min(bars(documentStore.project) * 16, s.from + SECONDS / unit(documentStore.project));
    const mine = ticket;
    state = s;
    modal(tr("Порівняння лімітерів"), '<studio-limiter-compare id="limiterContent" class="v"></studio-limiter-compare>');
    $('modal').addEventListener('close', close, { once:true });
    try {
      const a = await bounceRange(variant(s, false), s.from, s.to), b = await bounceRange(variant(s, true), s.from, s.to);
      if (mine !== ticket) return;
      const metrics = buffer => masteringMetrics(buffer,
        () => Error(tr("У цьому фрагменті немає чутного сигналу. Перейдіть на такт зі звуком.")));
      s.a = { buffer:a, ...metrics(a) };
      s.b = { buffer:b, ...metrics(b) };
      let difference = 0;
      for (let ch = 0; ch < 2; ch++) {
        const u = a.getChannelData(ch), v = b.getChannelData(ch);
        for (let i = 0; i < u.length; i++) difference = Math.max(difference, Math.abs(u[i] - v[i]));
      }
      s.same = difference < .001;
    } catch (e) {
      if (mine === ticket) s.error = e.message;
    }
    if (mine === ticket) paint();
  }
  function paint() { $('limiterContent')?.refresh(); }
  function view() {
    const s = state;
    if (s?.error) return { status:'error', message:s.error };
    if (!s?.b) return { status:'loading' };
    // The audio buffers stay with the player.
    const metrics = ({ peak, lufs, crest }) => ({ peak, lufs, crest });
    return { status:'ready', a:metrics(s.a), b:metrics(s.b), same:s.same, smooth:s.smooth,
      first:s.from / 16 + 1, last:Math.ceil(s.to / 16), playing:playback?.now };
  }
  // Both versions run together, only their gains change.
  function listen(key) {
    const s = state, c = context();
    if (!s?.b) return;
    if (!playback) {
      stop(false);
      silencePreview();
      const quiet = Math.min(s.a.lufs, s.b.lufs), at = c.currentTime + .03;
      playback = { sources:[], gains:{} };
      // The render of B has a few more frames at its end. Both must repeat after the same time.
      const end = Math.min(s.a.buffer.length, s.b.buffer.length) / s.a.buffer.sampleRate;
      for (const k of ['a', 'b']) {
        const source = c.createBufferSource(), gain = c.createGain();
        source.buffer = s[k].buffer;
        source.loop = true;
        source.loopEnd = end;
        gain.gain.value = 0;
        source.connect(gain).connect(c.destination);
        source.start(at);
        playback.sources.push(source);
        playback.gains[k] = { node:gain.gain, level:.8 * 10 ** ((quiet - s[k].lufs) / 20) };
      }
    }
    playback.now = key;
    for (const k of ['a', 'b']) playback.gains[k].node.setTargetAtTime(k === key ? playback.gains[k].level : 0, c.currentTime, .004);
    paint();
  }
  function choose(smooth) {
    const s = state;
    if (!valid(s)) return notify(tr("Проєкт змінився. Відкрийте порівняння ще раз."));
    $('modal').close();
    if (smooth === s.smooth) return;
    if (!s.master && documentStore.project.tracks[s.track].lock) return notify(tr('Доріжку заблоковано'));
    commit(tr("Алгоритм лімітера"), () => {
      const f = (s.master ? documentStore.project.master : documentStore.project.tracks[s.track]).rack[s.index];
      if (smooth) f.smooth = true; else delete f.smooth;
    });
  }
  return { view, open:index => open(index).catch(fail), listen, choose, stop() { silence(); paint(); } };
})();

export { limiterCompare };
