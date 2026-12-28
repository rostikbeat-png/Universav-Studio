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
    const s = { project:documentStore.project, revision:documentStore.revision, master:masterEdit,
      track:editorSelection.track, index, smooth:!!f.smooth, from:bar * 16 };
    s.to = Math.min(bars(p) * 16, s.from + SECONDS / unit(p));
    const mine = ticket;
    state = s;
    modal(txt('Порівняння лімітерів', 'Compare limiters'), '<div id="limiterContent" class="v"></div>');
    $('modal').addEventListener('close', close, { once:true });
    paint();
    try {
      const a = await bounceRange(variant(s, false), s.from, s.to), b = await bounceRange(variant(s, true), s.from, s.to);
      if (mine !== ticket) return;
      const metrics = buffer => masteringMetrics(buffer,
        () => Error(txt('У цьому фрагменті немає чутного сигналу. Перейдіть на такт зі звуком.', 'This part has no audible signal. Go to a bar with sound.')));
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
  function paint() {
    const el = $('limiterContent'), s = state;
    if (!el || !s) return;
    const names = { a:txt('A · Попередній', 'A · Previous'), b:txt('B · Плавний', 'B · Smooth') };
    if (s.error) { el.innerHTML = '<p class="warn">' + esc(s.error) + '</p>'; return; }
    if (!s.b) { el.innerHTML = '<p>' + txt('Рендер обох варіантів…', 'Rendering both versions…') + '</p>'; return; }
    const row = (label, key) => '<tr><th>' + label + '</th><td>' + s.a[key] + '</td><td>' + s.b[key] + '</td></tr>';
    el.innerHTML = '<p class="mutedText">' + txt('Попередній різко обрізає піки. Плавний завчасно зменшує гучність перед піком, тому майже не спотворює.',
      'The previous one cuts the peaks off. The smooth one lowers the level just before a peak, so it adds almost no distortion.') + '</p>' +
      '<table class="masterMetrics"><thead><tr><th></th><th>' + names.a + '</th><th>' + names.b + '</th></tr></thead><tbody>' +
      row(txt('Пік семплів, dBFS', 'Sample peak, dBFS'), 'peak') + row('LUFS-I', 'lufs') + row(txt('Крест, dB', 'Crest, dB'), 'crest') + '</tbody></table>' +
      (s.same ? '<p>' + txt('У цьому фрагменті піки не досягають лімітера: обидва варіанти однакові.', 'The peaks of this part do not reach the limiter: both versions are the same.') + '</p>' : '') +
      '<div class="flex">' + ['a', 'b'].map(k => '<button data-limiter="' + k + '" aria-pressed="' + (playback?.now === k) + '" class="' + (playback?.now === k ? 'on' : '') +
        '" onclick="limiterCompare.listen(\'' + k + '\')">' + names[k] + '</button>').join('') + btn(txt('Стоп', 'Stop'), 'limiterCompare.stop()') + '</div>' +
      '<small>' + txt('Гучність вирівняно, перемикання не перериває звук. Такти ', 'Levels are matched, switching does not interrupt the sound. Bars ') +
        (s.from / 16 + 1) + '–' + Math.ceil(s.to / 16) + '. ' +
        txt('Обмежуються піки семплів. Це не true-peak лімітер.', 'Sample peaks are limited. This is not a true-peak limiter.') + '</small>' +
      '<div class="flex">' + btn(txt('Залишити попередній', 'Use previous'), 'limiterCompare.choose(false)', s.smooth ? '' : 'primary') +
        btn(txt('Використати плавний', 'Use smooth'), 'limiterCompare.choose(true)', s.smooth ? 'primary' : '') + '</div>';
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
    if (!valid(s)) return notify(txt('Проєкт змінився. Відкрийте порівняння ще раз.', 'The project changed. Open the comparison again.'));
    $('modal').close();
    if (smooth === s.smooth) return;
    if (!s.master && p.tracks[s.track].lock) return notify(tr('Доріжку заблоковано'));
    commit(txt('Алгоритм лімітера', 'Limiter algorithm'), () => {
      const f = (s.master ? p.master : p.tracks[s.track]).rack[s.index];
      if (smooth) f.smooth = true; else delete f.smooth;
    });
  }
  return { open:index => open(index).catch(fail), listen, choose, stop() { silence(); paint(); } };
})();
