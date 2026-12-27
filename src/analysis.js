let analysisResult = null;
function estimateTempo(a, sr) {
  const hop = Math.round(sr / 200),
    rate = sr / hop,
    E = [];
  let last = 0,
    lo = 0,
    mid = 0,
    H = [],
    max = 0;
  for (let i = 0; i < a.length - hop; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) {
      let v = a[j];
      lo += 0.021 * (v - lo);
      mid += 0.24 * (v - mid);
      e +=
        Math.abs(v - mid) * 2 + Math.abs(lo) * 0.5 + Math.abs(mid - lo) * 0.22;
    }
    H.push(e);
    max = Math.max(max, e);
  }
  for (let i = 2; i < H.length - 2; i++) {
    let n = Math.max(0, H[i] - Math.max(H[i - 1], H[i - 2]));
    E.push(n ** 2);
  }
  let threshold = avg(E) * 2;
  for (let i = 0; i < E.length; i++)
    E[i] = Math.sqrt(Math.max(0, E[i] - threshold));

  let best = -1,
    bpm = 0,
    sc = [];
  for (
    let lag = Math.round((rate * 60) / 195);
    lag <= (rate * 60) / 55;
    lag++
  ) {
    let v = 0;
    for (let i = lag; i < E.length; i++) v += E[i] * E[i - lag];
    v *= 1 - 0.0005 * lag;
    sc[lag] = v;
    if (v > best) {
      best = v;
      bpm = lag;
    }
  }
  if (!best) return 0;
  let l = sc[bpm - 1] || 0,
    r = sc[bpm + 1] || 0;
  return Math.round(
    (rate * 60) / (bpm + (0.5 * (r - l)) / (2 * best - r - l || 1)),
  );
}
function analyzeRef(buf) {
  let sr = buf.sampleRate,
    a = buf.getChannelData(0).subarray(0, sr * 150),
    bpm = estimateTempo(a, sr);
  if (!bpm || a.length < sr * 1.6) throw Error(tr("Замало ритмічного матеріалу"));
  let N = Math.min(8192, Math.floor(sr * 0.16)),
    hop = (60 / bpm) * sr,
    coefs = range(48).map((i) => 2 * Math.cos((Math.PI * 2 * hz(36 + i)) / sr)),
    chroma = range(12).map(() => 0),
    blocks = [];
  let w = Float32Array.from(
    { length: N },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
  );
  for (let k = 0; k * hop + N < a.length; k++) {
    let offset = Math.floor(k * hop + 0.12 * hop),
      bar = (blocks[Math.floor(k / 4)] ??= {
        ch: range(12).map(() => 0),
        energy: 0,
      });
    if (offset + N >= a.length) break;
    let seg = a.slice(offset, offset + N);
    for (let i = 0; i < N; i++) {
      bar.energy += seg[i] ** 2;
      seg[i] *= w[i];
    }
    coefs.forEach((c, i) => {
      let b = 0,
        z = 0;
      for (let j = 0; j < N; j++) {
        let v = seg[j] + c * b - z;
        z = b;
        b = v;
      }
      let amp = Math.sqrt(Math.max(0, b * b + z * z - c * b * z));
      bar.ch[i % 12] += amp;
      chroma[i % 12] += amp;
    });
  }
  function best(ch, triad = false) {
    let scores = [];
    for (let key = 0; key < 12; key++)
      for (let m of ["major", "minor"]) {
        let pcs = scale[m],
          score = 0;
        for (let i = 0; i < 12; i++) {
          let j = pcs.indexOf(i);
          score +=
            ch[(i + key) % 12] *
            ([1.25, triad ? 0 : 0.45, 1, 0.4, 1, 0.4, 0.48][j] ?? -0.24) *
            (triad && ![0, 2, 4].includes(j) ? 0 : 1);
        }
        scores.push({ key, mode: m, score });
      }
    return scores.sort((a, b) => b.score - a.score)[0];
  }
  let tonality = best(chroma),
    sections = [],
    last = -1,
    max = Math.max(...blocks.map((b) => b.energy));
  blocks.forEach((b, i) => {
    let level = b.energy / max < 0.2 ? 0 : b.energy / max < 0.6 ? 1 : 2;
    if (last !== level) {
      sections.push({bar:i+1, level:["тихо","розвиток","пік"][level]});
      last = level;
    }
  });
  return {
    bpm,
    ...tonality,
    chords: blocks.map((b) => {
      let k = best(b.ch, true);
      return keys[k.key] + (k.mode === "minor" ? "m" : "");
    }),
    sections,
  };
}
function referencePanel() {
  let a = analysisResult;
  $("main").innerHTML =
    `<div class="v padded"><h2>${tr("Аналіз референсу")}</h2><div class="card v"><label>${tr("Обрати WAV / MP3")} <input type="file" accept="audio/*" onchange="analyzeFile(this).catch(fail)"></label><p class="mutedText">${tr("Локальна оцінка перших 150 секунд за атаками, частотами нот і змінами гучності. Для стабільного 4/4. Можливі подвійний або половинний темп, плутанина паралельних тональностей і неточні межі.")}</p><div id="reading"></div></div>
 ${a ? `<div class="card v"><h3>${esc(a.name)} · ≈ ${a.bpm} BPM · ${ton(a)}</h3><b>${tr("Ймовірні акорди за тактами")}</b><p>${a.chords.join(" / ")}</p><b>${tr("Межі за енергією · номер такту")}</b><p>${a.sections.map(z=>z.bar+" · "+tr(z.level)).join(", ")}</p>${btn(tr("Застосувати темп і тональність"), "commit(tr('Референс'),()=>{p.bpm=analysisResult.bpm;transpose(p,analysisResult.key,analysisResult.mode)})")}</div>` : ""}</div>`;
}
async function analyzeFile(el) {
  let file = el.files[0];
  if (!file) return;
  $("reading").textContent = tr("Аналізую…");
  let res = analyzeRef(
    await context().decodeAudioData(await file.arrayBuffer()),
  );
  analysisResult = { name: file.name, ...res };
  if (tab === "reference") referencePanel();
}

// Normalized autocorrelation on short mono frames, voiced sections only.
function voicePitch(buf, x, offset = 0) {
  const a = buf.getChannelData(0),
    sr = buf.sampleRate,
    skip = Math.max(1, Math.floor(sr / 11000)),
    hop = Math.round(sr * 0.04),
    result = [],
    segments = [];
  let active;
  for (let h = 0; h < a.length; h += hop) {
    let n = Math.min(hop, a.length - h),
      lag = 0,
      best = 0,
      score = [],
      energy = 0;
    for (let i = 0; i < n; i += skip) energy += a[h + i] ** 2;
    let rms = Math.sqrt((energy * skip) / n);
    if (rms > 0.009 && n > sr * 0.025) {
      for (
        let d = Math.floor(sr / 880 / skip);
        d <= Math.ceil(sr / 72 / skip);
        d++
      ) {
        let dot = 0,
          power = 0;
        for (let i = h; i < h + n - d * skip; i += skip) {
          let v = a[i],
            w = a[i + d * skip];
          dot += v * w;
          power += v * v + w * w;
        }
        score[d] = (2 * dot) / (power + 1e-10);
        if (
          score[d - 1] > 0.76 &&
          score[d - 1] > score[d] &&
          score[d - 1] > score[d - 2] &&
          score[d - 1] > best + 0.028
        ) {
          best = score[d - 1];
          lag =
            d -
            1 +
            (0.5 * (score[d] - score[d - 2])) /
              (2 * score[d - 1] - score[d] - score[d - 2] || 1);
        }
      }
    }
    let midi = lag > 0 ? 69 + 12 * Math.log2(sr / (lag * skip * 440)) : 0,
      target = midi ? nearest(midi, x.key, x.mode) : 0;
    let frame = { h, n, period: lag * skip, midi, target };
    result.push(frame);
    if (!target) {
      active = null;
      continue;
    }
    if (!active || active.n !== target) {
      active = {
        n: target,
        s: offset + h / sr / unit(x),
        v: clamp(rms * 3, 0.16, 0.9),
        d: 0,
      };
      segments.push(active);
    }
    active.d += n / sr / unit(x);
  }
  return {
    frames: result,
    notes: segments.filter((n) => n.d * unit(x) > 0.074),
  };
}
// Overlap and add voice periods at the target spacing. Keep unvoiced audio dry.
function tuneMono(buf, frames) {
  let a = buf.getChannelData(0),
    sr = buf.sampleRate,
    L = a.length,
    b = new AudioBuffer({ sampleRate: sr, numberOfChannels: 2, length: L }),
    v = b.getChannelData(0),
    w = new Float32Array(L);
  let gate = 0;
  for (let f of frames) {
    if (!f.target) {
      gate = f.h + f.n;
      continue;
    }
    let P = f.period,
      dst = sr / hz(f.target);
    for (let o = Math.max(gate, f.h); o < f.h + f.n; o += dst) {
      let pos = f.h + Math.round((o - f.h) / P) * P;
      for (let i = -Math.floor(P); i <= P; i++) {
        let k = Math.round(o + i),
          j = Math.round(pos + i);
        if (k < 0 || j < 0 || k >= L || j >= L) continue;
        let gain = 0.5 + 0.5 * Math.cos((Math.PI * i) / P);
        w[k] += gain;
        v[k] += gain * a[j];
      }
      gate = o + dst;
    }
  }
  for (let i = 0; i < L; i++) v[i] = w[i] > 0.001 ? v[i] / w[i] : a[i];
  b.copyToChannel(v, 1);
  return b;
}
async function vocalTool(tune) {
  let t = current(),
    n = t.notes[clipIndex],
    id = p.id,
    version = rev,
    b = await clipBuf(n, p);
  if (b.duration > 150) throw Error(tr("Для аналізу потрібен фрагмент до 150 с"));
  let { notes, frames } = voicePitch(b, p, n.s);
  if (!notes.length)
    throw Error(tr("Не знайдено стійких нот. Спробуйте чистий голос."));
  if (id !== p.id || rev !== version) return;
  if (tune) {
    let v = tuneMono(b, frames),
      asset = await addAsset(
        tr("Корекція · ") + bank[n.src].name,
        new Uint8Array(audioWav(v)),
      );
    if (id !== p.id || rev !== version) return;
    let layer = track(6, tr("Корекція"), "audio");
    layer.rack = copy(t.rack);
    layer.notes = [{ s: n.s, n: 60, d: n.d, v: n.v, src: asset.id }];
    commit(tr("Корекція · ") + ton(p), () => {
      if (!t.lock) t.mute = true;
      sel = p.tracks.push(layer) - 1;
      clipIndex = 0;
    });
  } else {
    let layer = track(3, tr("Наспів"), "synth");
    layer.notes = notes.filter((a) => a.s < bars(p) * 16);
    commit(tr("Наспів у MIDI"), () => {
      sel = p.tracks.push(layer) - 1;
      pane = "notes";
      focused = null;
    });
  }
}
