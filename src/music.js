"use strict";
const $ = (id) => document.getElementById(id),
  copy = structuredClone,
  clamp = (n, a, b) => Math.max(a, Math.min(n, b)),
  num = (n, a, b, d = a) => (Number.isFinite(+n) ? clamp(+n, a, b) : d);
const uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  seed = () => crypto.getRandomValues(new Uint32Array(1))[0],
  pick = (a, r) => a[Math.floor(r() * a.length)],
  range = (n) => Array.from({ length: n }, (_, i) => i),
  uniq = (a) => [...new Set(a)],
  avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function rand(s) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const keys = "C C# D D# E F F# G G# A A# B".split(" "),
  pitch = (n) => keys[n % 12] + (Math.floor(n / 12) - 1),
  scale = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] },
  mode = (x) => (x.mode === "minor" ? tr("мінор") : tr("мажор")),
  ton = (x) => keys[x.key] + " " + mode(x),
  bars = (x) => x.sections.reduce((a, b) => a + b.bars, 0),
  unit = (x) => 15 / x.bpm;
const PACK = JSON.parse($("pack").textContent),
  bank = Object.fromEntries(PACK.map((e) => [e.id, e])),
  categories = uniq(PACK.map((e) => e.cat)),
  pool = (c) => PACK.filter((e) => e.cat === c);
function soundName(e) {
  if (!e?.parts || !e.id.startsWith("v")) return e?.name;
  return tr(e.cat) + e.name.slice(e.cat.length);
}
const source = (e) =>
  "https://github.com/sgossner/VSCO-2-CE/" +
  (e.path
    ? "blob/master/" + e.path.split("/").map(encodeURIComponent).join("/")
    : "");
function credit(e) {
  return !e
    ? ""
    : e.id[0] !== "v"
      ? e.name + " · " + (e.online ? [onlineCredit(e),e.tags].filter(Boolean).join(" · ") : (e.tags || tr("імпорт користувача, перевірте права")))
      : soundName(e) +
        tr(" · VSCO 2 CE · Sam Gossner, Simon Dalzell · нарізка Elan Hickler · CC0 1.0 · ") +
        (e.parts
          ? tr("композиція із записів ") +
            e.parts.map((i) => bank[i].name).join(", ")
          : tr("запис, обрізано, моно, MP3")) +
        " · " +
        source(e);
}
const styleNames = labels([
  "Темний треп",
  "Drill",
  "Phonk",
  "Rage",
  "Boom bap",
  "Lo-fi",
  "Поп-хіт",
  "Кінострунні",
  "House",
  "DnB",
  "Hard techno",
  "Живий рок",
  "R&B",
  "Афро / Денсхол",
  "Ембієнт",
]);
const bpms = [
    140, 142, 138, 152, 90, 78, 112, 84, 124, 174, 155, 122, 88, 104, 72,
  ],
  moods = labels([
    "Холодний простір",
    "Рваний пульс",
    "Касетний морок",
    "Неоновий напір",
    "Пружний свінг",
    "Теплий шум",
    "Світлий приспів",
    "Повільне наростання",
    "Танцювальний рух",
    "Ламаний брейк",
    "Щільний рейв",
    "Живі акценти",
    "М’які розспіви",
    "Карибський ритм",
    "Прозорі шари",
  ]);
const grooveNames = labels([
  "Trap",
  "Drill",
  "Phonk",
  "Rage",
  "Boom bap swing",
  "Lo-fi",
  "Поп",
  "Cinematic",
  "House",
  "DnB",
  "Hard techno",
  "Live rock",
  "R&B",
  "Афро",
  "Ambient",
]);
const grooves = [
  [0, 6, 10, 15],
  [0, 7, 10, 14],
  [0, 3, 8, 11],
  [0, 4, 7, 10, 12],
  [0, 6, 8, 13],
  [0, 5, 10],
  [0, 6, 8, 12],
  [0, 10],
  [0, 4, 8, 12],
  [0, 10, 13],
  [0, 4, 8, 12],
  [0, 7, 8, 10],
  [0, 7, 11],
  [0, 3, 7, 10, 14],
  [0],
];
const sectionNames = labels({
    i: "Вступ",
    v: "Куплет",
    h: "Приспів",
    b: "Бридж",
    d: "Дроп",
    f: "Фінал",
  }),
  schemes = [
    "hivhbf",
    "ivhvhf",
    "hvbhvf",
    "ibdvdif",
    "ivhbdhf",
    "ivbhvf",
    "ivhvdhf",
  ],
  schemeNames = labels([
    "Приспів на старті",
    "Куплет на старті",
    "Холодний старт",
    "Два дропи",
    "Зміна на half-time",
    "Тихий бридж",
    "Щільний фінал",
  ]);
const harmNames = labels([
    "Діатоніка",
    "Модальна",
    "Запозичення",
    "Педаль",
    "Хроматичний бас",
    "Контрастний бридж",
  ]),
  formNames = labels(["Діалог", "Синкопи", "Стрибки", "Варіація", "Плавний рух"]),
  progress = [
    [0, 5, 2, 6],
    [0, 3, 6, 0],
    [0, 5, 3, 4],
    [0, 2, 5, 3],
    [0, 6, 5, 4],
    [0, 2, 3, 5],
  ];
const colors = [
    "#ff9379",
    "#c19bff",
    "#6ae1c2",
    "#80b9ff",
    "#f096cf",
    "#f2ca78",
    "#93dce9",
    "#bfc9da",
  ],
  icons = ["drum", "bass", "keys", "note", "waves", "audio-lines", "mic", "audio"],
  waveforms = ["sine", "triangle", "sawtooth", "square"],
  instrumentKeys = {
    drum: "Драм-синт і кіт",
    synth: "Субтрактивний",
    fm: "FM-синтез",
    sample: "Семплер",
    audio: "Аудіокліпи",
  },
  instruments = labels(instrumentKeys);
const kitNames = [
    "Trap",
    "Drill / Phonk",
    "Boom bap",
    "Live",
    "Lo-fi",
    "House",
  ],
  kitIds = [0, 1, 1, 0, 2, 4, 5, 3, 5, 3, 5, 3, 4, 5, 4];
function kit(k, s = 0) {
  return Object.fromEntries(
    ["Бочка", "Малий", "Метал", "Шейкер", "Перкусія"].map((c, i) => {
      let a = pool(c);
      if (i === 2) a = a.filter((e) => /cabasa|hitstick|muted/.test(e.name));
      if (i === 3) a = pool("Метал").filter((e) => /susCymb1-hit/.test(e.name));
      return [[36, 38, 42, 46, 39][i], a[(k * 5 + (s % 5) + i) % a.length].id];
    }),
  );
}
const fxnames = labels({
  eq8:"8-Band EQ",
  highpass:"High-pass",
  lowpass:"Low-pass",
  eq: "Еквалайзер",
  comp: "Компресор",
  drive: "Сатурація",
  crush: "Bitcrush",
  chorus: "Хорус",
  flanger: "Фленжер",
  phaser: "Фейзер",
  delay: "Дилей",
  verb: "Реверберація",
  limit: "Лімітер",
});
const fx = (id, v) => ({ id, v, on: true });
function track(i, name, inst = "synth") {
  return {
    kind: i,
    name,
    inst,
    notes: [],
    vol: [0.78, 0.51, 0.63, 0.74, 0.39, 0.5, 0.8, 0.68][i],
    pan: 0,
    mute: false,
    solo: false,
    lock: false,
    cut: 15500,
    wave: "triangle",
    second: "sine",
    detune: 6,
    attack: 0.006,
    release: 0.17,
    rack: [fx("eq", 0)],
    map: {},
    auto: {},
    duck: 0,
    takes: [],
  };
}
function sections(s, len) {
  let a = schemes[s].split(""),
    w = a.map((c, i) =>
      c === "v" ? 4 : c === "h" || c === "d" ? 3 : c === "b" ? 2 : 1,
    ),
    total = w.reduce((x, y) => x + y),
    start = 0;
  return a.map((id, i) => {
    let end =
      i === a.length - 1
        ? len
        : clamp(
            Math.round(
              (w.slice(0, i + 1).reduce((x, y) => x + y) * len) / total,
            ),
            start + 1,
            len - a.length + i + 1,
          );
    let t = { id, start, bars: end - start };
    start = end;
    return t;
  });
}
const secAt = (x, b) =>
    x.sections.find((s) => b >= s.start && b < s.start + s.bars) ||
    x.sections.at(-1),
  mid = (x, d, base = 48) =>
    base + x.key + scale[x.mode][(d + 700) % 7] + 12 * Math.floor(d / 7);
function nearest(n, key, mode) {
  return range(128)
    .filter((m) => scale[mode].includes((m + 120 - key) % 12))
    .sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
}
const dnaNames = labels([
  "Темрява",
  "Енергія",
  "Щільність",
  "Дивакуватість",
  "Місце під вокал",
]);
function palette(x, s) {
  const r = rand(s),
    [dark, en, de, odd] = x.dna.map((v) => v / 100),
    k = x.kit;
  x.paletteSeed = s;
  x.tracks.slice(0, 6).forEach((t, i) => {
    if (t.lock || t.inst === "audio") return;
    t.wave = i === 1 ? "sine" : pick(waveforms, r);
    t.second = pick(
      waveforms.filter((a) => a !== t.wave),
      r,
    );
    t.detune = 2 + Math.floor(r() * 13);
    t.cut =
      i === 0 || i === 5
        ? 15000
        : i === 1
          ? 260 + r() * 740
          : Math.round(600 + (1.15 - dark) * (1200 + r() * 7200));
    t.release = i === 4 ? 1.4 : i === 1 ? 0.06 : 0.12 + r() * 0.45;
    t.attack = i === 4 ? 0.23 : 0.004 + r() * 0.01;
    t.rack = [
      fx("eq", Math.round(4 - 8 * dark)),
      fx("drive", +(i === 1 ? 0.22 + en * 0.38 : r() * 0.13).toFixed(2)),
      fx("delay", i === 3 ? 0.18 + odd * 0.11 : 0),
      fx("verb", i === 1 ? 0 : i === 4 ? 0.44 : 0.04 + r() * 0.18),
    ];
    if (i === 0) {
      t.map = kit(k, s);
      t.mix = [0.24, 0.34, 0.65, 0.94, 0.67, 0.32][k];
    }
    if (i === 1) {
      t.duck = 0.54;
      t.inst = "synth";
    }
    if (i === 2) {
      t.inst = "sample";
      t.sample =
        pick(
          pool(
            x.style === 0 && s % 2 === 1
              ? "Піаніно"
              : pick(
                  [
                    ["Піаніно", "Арфа"],
                    ["Струнні", "Скрипка"],
                    ["Орган", "Піаніно"],
                  ][x.style % 3],
                  r,
                ),
          ).filter((e) => e.n >= 43 && e.n <= 85),
          r,
        )?.id || pool("Піаніно")[0].id;
      t.pan = -0.14;
    }
    if (i === 3) {
      t.inst = pick(["fm", "sample", "synth"], r);
      if (t.inst === "fm") {
        t.wave = "sine";
        t.second = "sine";
      }
      t.sample = pick(
        pool(
          x.style === 2
            ? "Дзвони"
            : pick(["Арфа", "Дзвони", "Флейта", "Скрипка"], r),
        ),
        r,
      ).id;
      t.pan = 0.12;
    }
    if (i === 4) {
      t.wave = pick(["triangle", "sawtooth"], r);
      t.duck = 0.24;
    }
    if (i === 5) {
      t.map = {
        42: pick(pool("Шейкер"), r).id,
        39: pick(pool("Перкусія"), r).id,
        49: pick(pool("Ефекти"), r).id,
        46: pick(pool("Метал"), r).id,
      };
      t.mix = 1;
    }
  });
}
// Sound profiles are opt-in. Older projects retain their original instruments and signal graph.
const trapPiano = PACK.filter(e=>/^Keys\/Upright Nr1\/UR1_[A-G]#?\d_(?:pp|mf|f)_RR[12]\.wav$/i.test(e.path||''))
  .map(e=>{const m=/UR1_([A-G]#?)(\d)_(pp|mf|f)_RR([12])/.exec(e.path);return {id:e.id,root:12*(Number(m[2])+1)+keys.indexOf(m[1]),level:{pp:0,mf:1,f:2}[m[3]],rr:Number(m[4])}})
  // v259 has contradictory octave metadata; omit rather than risking a mistuned note.
  .filter(e=>e.id!=='v259');
const soundProfiles=['trap-drums','trap-808','upright-multisample','trap-pluck','trap-pad','trap-percussion'];
function trapZone(t,n) {
  if(t.soundProfile!=='upright-multisample'||t.inst!=='sample'||t.sample!=='v284'||n.src||t.map[n.n])return null;
  const level=n.v<.35?0:n.v<.68?1:2,rr=1+(Math.floor(n.s*4)+n.n)%2;
  return trapPiano.reduce((best,e)=>{
    const score=Math.abs(n.n-e.root)*10+Math.abs(level-e.level)*2+(e.rr===rr?0:1);
    return !best||score<best.score?{...e,score}:best;
  },null);
}
function noteSample(t,n) {return n.src||t.map[n.n]||trapZone(t,n)?.id||(t.inst==='sample'?t.sample:null);}
// Explicitly revoice a supplied new project. Notes, arrangement and musical timing are untouched.
// Mapping uses track indices, with null for roles which should not be changed.
function applyTrapSound(x,roleTracks=[0,1,2,3,4,5],master=true){
  const roles=[
    {inst:'drum',soundProfile:'trap-drums',vol:.48,pan:0,cut:17000,attack:.001,release:.08,duck:0,map:{38:'v34',39:'v43',42:'v162',46:'v171'},mix:1,rack:[]},
    {inst:'synth',soundProfile:'trap-808',vol:.38,pan:0,cut:520,attack:.008,release:.075,duck:.25,wave:'sine',second:'sine',detune:0,map:{},rack:[]},
    {inst:'sample',soundProfile:'upright-multisample',sample:'v284',vol:.34,pan:-.12,cut:4900,attack:.005,release:.36,duck:0,map:{},rack:[fx('verb',.17)]},
    {inst:'synth',soundProfile:'trap-pluck',vol:.28,pan:.15,cut:3100,attack:.007,release:.24,duck:0,wave:'triangle',second:'sine',detune:4,map:{},rack:[fx('delay',.16),fx('verb',.18)]},
    {inst:'synth',soundProfile:'trap-pad',vol:.16,pan:0,cut:1550,attack:.22,release:.85,duck:.13,wave:'triangle',second:'sine',detune:10,map:{},rack:[fx('chorus',.13),fx('verb',.20)]},
    {inst:'drum',soundProfile:'trap-percussion',vol:.22,pan:.11,cut:14000,attack:.002,release:.2,duck:0,map:{42:'v168',39:'v119',46:'v154',49:'v148'},mix:1,rack:[fx('verb',.07)]}
  ];
  roleTracks.forEach((idx,role)=>{const t=x.tracks[idx];if(idx!==null&&t&&!t.lock&&t.inst!=='audio'&&roles[role])Object.assign(t,roles[role]);});
  if(master){x.master.vol=.82;x.master.rack=[];delete x.master.processing;}
  return x;
}

function compose(x, s) {
  const r = rand(s),
    [dark, en, de, odd, space] = x.dna.map((v) => v / 100),
    g = x.groove,
    h = x.harm,
    f = x.form;
  let pattern = grooves[g].slice(),
    variant = x.variant;
  if (variant % 3 === 1) pattern.push([2, 5, 9, 11, 15][variant % 5]);
  if (variant % 3 === 2)
    pattern = pattern.map((k, j) => (j === 1 ? (k + 1) % 16 : k));
  pattern = uniq(pattern).sort((a, b) => a - b);
  let motif = range(5).map((_, i) =>
    f === 4
      ? i
      : f === 3 && i < 3
        ? 2
        : f === 2
          ? pick([0, 5, 7, 9], r)
          : Math.floor(r() * 7),
  );
  motif[0] = pick([0, 2, 4], r);
  x.tracks.slice(0, 6).forEach((t) => {
    if (!t.lock) t.notes = [];
  });
  function add(i, s, n, d, v, other = {}) {
    if (!x.tracks[i].lock)
      x.tracks[i].notes.push({
        s,
        n: clamp(n, 0, 127),
        d: Math.min(d, bars(x) * 16 - s),
        v: clamp(+v.toFixed(3), 0.015, 1),
        ...other,
      });
  }
  for (let b = 0; b < bars(x); b++) {
    let a = b * 16,
      z = secAt(x, b),
      j = b - z.start,
      id = z.id,
      hot = "hd".includes(id) || (id === "f" && x.scheme === 6),
      quiet = id === "i" || id === "b",
      end = j === z.bars - 1,
      deg = progress[h][b % 4],
      half = (x.scheme === 4 && id === "d") || [0, 1, 2, 3, 7].includes(g),
      root = mid(x, deg),
      ch = [root, mid(x, deg + 2), mid(x, deg + 4)],
      pulse = hot ? 1 : id === "v" ? 0.76 : 0.56;
    if (h === 1 && b % 4 === 1) ch[1] = root + 4;
    if (h === 2 && b % 4 === 3) ch[1] = root + (x.mode === "minor" ? 4 : 3);
    if (h === 5 && id === "b") ch = [root + 1, root + 5, root + 8];
    if (id !== "d" || j % 2 === 0)
      ch.forEach((n, i) => {
        add(2, a + i * 0.07, n, hot ? 6 : 11, 0.51 * pulse);
        if (hot) add(2, a + 9 + i * 0.05, n, 4, 0.34);
      });
    if (quiet || hot || id === "f")
      ch.slice(0, 2).forEach((n) => add(4, a, n + 12, 15.7, 0.34));
    if (!quiet || (id === "b" && x.scheme !== 5 && j % 2 === 1)) {
      let kicks = pattern.filter((k) => !k || r() < 0.72 + de * 0.45);
      if (end && id !== "f") kicks = kicks.filter((k) => k < 13);
      if (g === 14 || (id === "f" && !hot)) kicks = [0];
      for (let k of kicks) add(0, a + k, 36, 1.3, 0.74 + en * 0.21);
      if (g !== 14 && !(id === "f" && !hot)) {
        for (let k of half ? [8] : [4, 12])
          add(0, a + k, 38, 1, 0.69 + en * 0.18);
        for (
          let k = 0;
          k < 16;
          k += g === 9 || (g === 3 && hot) || de > 0.78 ? 1 : 2
        )
          if (r() < 0.48 + en * 0.55)
            add(
              0,
              a + k,
              k % 4 === 2 && g === 8 ? 46 : 42,
              0.7,
              (k % 4 ? 0.32 : 0.49) * (0.65 + r() * 0.48),
            );
        if (end)
          for (let k of [13, 14.5, 15, 15.5])
            add(0, a + k, 38, 0.4, 0.22 + 0.08 * (k - 13));
      }
      let bass =
        h === 3 ? 24 + x.key : h === 4 ? 36 + x.key - (b % 4) : ch[0] - 24;
      if (bass < 28) bass += 12;
      if (bass > 42) bass -= 12;
      kicks.forEach((k, i) => {
        let d = (kicks[i + 1] ?? 16) - k;
        add(
          1,
          a + k,
          bass + (k >= 10 && r() < 0.22 ? 12 : 0),
          d * (0.66 + r() * 0.31),
          0.69 + r() * 0.2,
          { glide: k >= 10 && r() < 0.36 ? 5 : 0 },
        );
      });
    }
    let steps = [
      [0, 3, 6, 11, 14],
      [1, 4, 7, 10, 13],
      [0, 2, 6, 9, 12],
      [0, 3, 6, 10, 14],
      [0, 4, 7, 10, 13],
    ][f];
    if (id !== "b" || j % 2 === 0)
      steps.forEach((k, i) => {
        if (
          i &&
          r() > (hot ? 0.96 : quiet ? 0.44 : 0.7) + de * 0.36 - space * 0.43
        )
          return;
        let v =
          motif[(i + (f === 0 && j % 2 ? 2 : 0)) % 5] +
          (j % 4 === 2 ? 2 : 0) +
          (r() < odd * 0.1 ? 7 : 0);
        if (id === "f" || (end && i >= 3)) v = 0;
        add(
          3,
          a + k,
          mid(x, v, 60) - (dark > 0.8 ? 12 : 0),
          Math.min(16 - k, 1.2 + r() * 2),
          (0.44 + r() * 0.23) * pulse,
        );
      });
    if (!quiet)
      for (let k of [3, 7, 11, 15])
        if (r() < 0.16 + de * 0.52) add(5, a + k, 42, 0.7, 0.14 + r() * 0.18);
    if (end) add(5, a + 12, 49, 4, 0.42);
    if (!j) add(5, a, 46, 5, 0.3);
  }
}
const defaultRoles = ["Барабани","Бас 808","Акорди","Мелодія","Атмосфера","Перкусія","Вокал"];
function projectBase(style, s, variation, opts) {
  let r = rand(s),
    g = style,
    scheme = variation
      ? s % 7
      : [1, 0, 2, 6, 1, 5, 0, 5, 3, 4, 3, 6, 5, 2, 5][g],
    len = opts.len || 24;
  let x = {
    v: 2,
    id: uid(),
    name: styleNames[g] + " · " + (s % 10000),
    seed: s,
    style: g,
    groove: g,
    variant: variation ? 1 + Math.floor(r() * 50) : 0,
    bpm: bpms[g] + (variation ? pick([-6, -3, 3, 6], r) : 0),
    key: variation
      ? Math.floor(r() * 12)
      : [5, 3, 1, 8, 2, 9, 0, 2, 7, 3, 5, 4, 10, 7, 0][g],
    mode: [6, 11, 13].includes(g) ? "major" : "minor",
    scheme,
    harm: variation ? Math.floor(r() * 6) : g % 6,
    form: variation ? Math.floor(r() * 5) : g % 5,
    kit: kitIds[g],
    swing: [4, 5, 12].includes(g) ? 0.23 : 0.04,
    dna: [g === 6 ? 25 : 69, [7, 14, 5].includes(g) ? 24 : 72, 48, 29, 62],
    tracks: defaultRoles.map((n, i) =>
      track(
        i,
        tr(n),
        ["drum", "synth", "sample", "fm", "synth", "drum", "audio"][i],
      ),
    ),
    master: {
      vol: 0.86,
      pan: 0,
      cut: 20000,
      rack: [
        fx("eq", 0),
        fx("comp", g === 14 ? 0.15 : 0.37),
        fx("limit", 0.92),
      ],
    },
    log: [],
    lyrics: {},
    ...opts,
  };
  x.tracks[6].rack = [
    fx("eq", 2),
    fx("comp", 0.44),
    fx("delay", 0.09),
    fx("verb", 0.16),
  ];
  x.sections ??= sections(x.scheme, len);
  return x;
}
const sectionLabel = z => z.plain ? tr("Аранжування") : sectionNames[z.id];
function blankProject(length = 16) {
  // v2 needs a contiguous time map and fixed producer roles.
  const x = projectBase(0, seed(), false, {
    name: tr("Новий проєкт"), bpm: 120, key: 0, mode: "major", swing: 0, kit: 3,
    sections: [{id:"v", plain:true, start:0, bars:length}],
  });
  x.tracks[1].name = tr("Бас");
  x.tracks[2].sample = pool("Піаніно")[0].id;
  for (const t of x.tracks) {
    if (t.inst === "drum") t.mix = 0;
    t.rack = [];
  }
  x.master.rack = [fx("limit", 0.92)];
  return x;
}
function create(style = 0, s = seed(), variation = false, opts = {}) {
  const x = projectBase(style, s, variation, opts);
  palette(x, s + 99);
  compose(x, s);
  if(style===0)applyTrapSound(x);
  return x;
}
const idsOf = (t) =>
  uniq(
    t.notes
      .map(
        (n) => noteSample(t,n),
      )
      .filter(Boolean),
  );
const credits = (x) =>
  uniq(x.tracks.flatMap(idsOf))
    .map((id) => credit(bank[id]))
    .filter(Boolean)
    .join("\n");
const timbre = (t) =>
  [
    t.inst,
    t.wave,
    t.second,
    Math.round(t.cut / 180),
    t.detune,
    t.sample,
    ...Object.values(t.map),
  ].join("/");
function fingerprint(x) {
  const seq = (i) =>
      x.tracks[i].notes.slice().sort((a, b) => a.s - b.s || a.n - b.n),
    mel = seq(3);
  return [
    x.bpm,
    keys[x.key] + (x.mode === "minor" ? " мінор" : " мажор"),
    x.sections.map((s) => s.id + s.bars).join(""),
    seq(2).map((n) => n.n % 12),
    mel.map((n, i) => n.n - (mel[i - 1] || n).n),
    seq(0).map((n) => (n.s % 16) + "-" + n.n),
    x.tracks.slice(0, 6).map(timbre),
    x.tracks.slice(0, 6).map((t) => JSON.stringify(t.rack)),
  ];
}
function similarity(a, b) {
  return Math.round(
    a.reduce(
      (sum, v, i) =>
        sum +
        [6, 6, 17, 14, 16, 15, 16, 10][i] *
          (Array.isArray(v)
            ? v.length || b[i].length
              ? v.filter((n, j) => n === b[i][j]).length /
                Math.max(v.length, b[i].length)
              : 1
            : +(v === b[i])),
      0,
    ),
  );
}
function distinct(x, others) {
  const max = () => {
    let f = fingerprint(x);
    return Math.max(0, ...others.map((o) => similarity(f, o)));
  };
  let before = max(),
    count = 0;
  const repeats = () =>
    others.slice(0, 2).some((f) => f[2] === fingerprint(x)[2]);
  while ((max() >= 72 || repeats()) && count++ < 25) {
    x.seed = (x.seed + 7919) >>> 0;
    x.scheme = (x.scheme + 1) % 7;
    x.sections = sections(x.scheme, bars(x));
    x.variant += 7;
    x.harm = (x.harm + 1) % 6;
    x.form = (x.form + 1) % 5;
    palette(x, x.seed + 81);
    compose(x, x.seed);
  }
  x.sim = max();
  x.before = before;
  x.mutations = count;
  if (x.sim >= 72) throw Error(tr("Надто схоже. Змініть параметри."));
  return x;
}
