function download(name, data, type = "application/octet-stream") {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name.replace(/[\\/:*?"<>|]/g, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
let projectWorker;
try {
  const source = typeof document !== "undefined" ? $("project-worker")?.textContent : "";
  if (typeof Worker !== "undefined" && source) {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    projectWorker = new Worker(url);
    URL.revokeObjectURL(url);
  }
} catch (_) {}
let projectWorkerRequest = 0;
function scheduleProjectWorker(item) {
  if (!projectWorker) return;
  projectWorker.postMessage({
    id: ++projectWorkerRequest,
    project: item.x,
    history: item.history,
  });
}
function midi(x, stem = -1) {
  let be = (n, k) => range(k).map((i) => (n >>> ((k - i - 1) * 8)) & 255),
    vl = (n) => {
      let a = [n & 127];
      while ((n >>= 7)) a.unshift((n & 127) | 128);
      return a;
    },
    chunk = (a) => [77, 84, 114, 107, ...be(a.length, 4), ...a],
    tempo = Math.round(60000000 / x.bpm),
    ts = [
      chunk([
        0,
        255,
        81,
        3,
        ...be(tempo, 3),
        0,
        255,
        88,
        4,
        4,
        2,
        24,
        8,
        0,
        255,
        47,
        0,
      ]),
    ];
  x.tracks.forEach((t, i) => {
    if ((stem >= 0 && stem !== i) || t.inst === "audio") return;
    let ch = t.inst === "drum" ? 9 : i % 9,
      ev = [];
    t.notes.forEach((n) => {
      if(n.muted)return;
      let s = Math.round(n.s * 120);
      ev.push(
        [s, 144 | ch, n.n, clamp(Math.round(n.v * 127), 1, 127)],
        [s + Math.max(1, Math.round(n.d * 120)), 128 | ch, n.n, 0],
      );
    });
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let last = 0,
      title = [...new TextEncoder().encode(t.name)],
      a = [0, 255, 3, ...vl(title.length), ...title];
    ev.forEach((e) => {
      a.push(...vl(e[0] - last), ...e.slice(1));
      last = e[0];
    });
    ts.push(chunk([...a, 0, 255, 47, 0]));
  });
  return new Uint8Array([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    1,
    ...be(ts.length, 2),
    1,
    224,
    ...ts.flat(),
  ]);
}
function readMidi(bytes) {
  let v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    i = 0,
    U = () => v.getUint8(i++),
    D = () => {
      let n = v.getUint32(i);
      i += 4;
      return n;
    },
    W = () => {
      let n = v.getUint16(i);
      i += 2;
      return n;
    },
    vl = () => {
      let n = 0,
        c;
      do {
        c = U();
        n = n * 128 + (c & 127);
        if (n > 268435455) throw Error("MIDI VLQ");
      } while (c >= 128);
      return n;
    };
  if (D() !== 0x4d546864 || D() !== 6 || W() > 1)
    throw Error(tr("Потрібен MIDI формату 0 або 1"));
  let count = W(),
    ppq = W(),
    bpm = 0,
    out = [],
    length = 0;
  if (ppq > 32767 || !ppq) throw Error(tr("Час SMPTE не підтримується"));
  while (count--) {
    if (D() !== 0x4d54726b) throw Error(tr("Пошкоджено MIDI"));
    let size = D(),
      end = i + size,
      time = 0,
      running,
      title = "",
      on = {},
      groups = {};
    while (i < end) {
      time += vl();
      let op = U();
      if (op < 128) {
        i--;
        op = running;
        if (!op) throw Error(tr("Статус MIDI"));
      } else if (op < 240) running = op;
      if (op === 255) {
        let type = U(),
          len = vl();
        if (type === 81 && !bpm && len === 3)
          bpm = 60000000 / (v.getUint16(i) * 256 + v.getUint8(i + 2));
        if (type === 3)
          title = new TextDecoder().decode(bytes.slice(i, i + len));
        i += len;
        continue;
      }
      if (op === 240 || op === 247) {
        let len = vl();
        i += len;
        continue;
      }
      let ch = op & 15,
        cmd = op >> 4,
        n = U(),
        vel = cmd === 12 || cmd === 13 ? 0 : U(),
        key = ch * 128 + n;
      if (cmd === 9 && vel)
        (on[key] ??= []).push([(time * 4) / ppq, vel / 127]);
      else if ((cmd === 8 || cmd === 9) && on[key]?.length) {
        let [s, v] = on[key].shift(),
          d = Math.max(0.025, (time * 4) / ppq - s);
        (groups[ch] ??= []).push({ s, n, d, v });
        length = Math.max(length, s + d);
      }
    }
    for (let [ch, notes] of Object.entries(groups))
      out.push({
        dr: +ch === 9,
        name: title || "MIDI " + (out.length + 1),
        notes,
      });
  }
  if (!out.length || length > 16 * 512)
    throw Error(tr("MIDI порожній або довший за 512 тактів"));
  return { bpm: bpm || 120, out, length };
}
const hosted = document.documentElement.hasAttribute("data-local");
let db,
  projects = [],
  p,
  editorSession = false,
  offlineWrites = new Set(),
  offlineFailures = new Set(),
  history = [],
  future = [],
  bar = 0,
  sel = 0,
  tab = "studio",
  pane = "notes",
  draft = "",
  proposal = null,
  rev = 0,
  focused = null,
  saveState = "Збереження…",
  scope = "all",
  message = "",
  clipIndex = 0;
const pref = (k, d) => {
    if (hosted || k === "config") return d;
    try {
      return JSON.parse(localStorage.getItem("us2." + k)) ?? d;
    } catch {
      return d;
    }
  },
  remember = (k, v) => {
    if (hosted || k === "config") return;
    try {
      localStorage.setItem("us2." + k, JSON.stringify(v));
    } catch {}
  };
function request(q) {
  return new Promise((ok, no) => {
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
function store(k, mode = "readonly") {
  return db.transaction(k, mode).objectStore(k);
}
async function put(k, v) {
  if (hosted && k === "audio") return;
  if (!db) throw Error(tr("Сховище недоступне"));
  let t = store(k, "readwrite");
  t.put(v);
  await new Promise((ok, no) => {
    t.transaction.oncomplete = ok;
    t.transaction.onabort = () => no(t.transaction.error);
  });
}
async function init() {
  try {
    let q = indexedDB.open("UAStudio2", 1);
    q.onupgradeneeded = () =>
      ["music", "audio"].forEach((k) =>
        q.result.createObjectStore(k, { keyPath: "id" }),
      );
    db = await request(q);
    for (let e of await request(store("audio").getAll())) bank[e.id] = e;
    projects = await request(store("music").getAll());
    archived=projects.filter(o=>o.removed);projects=projects.filter(o=>!o.removed);
  } catch {
    saveState = "Тільки в пам’яті";
  }
  projects.sort((a,b)=>(b.updated||0)-(a.updated||0));
  p = blankProject();
  history = [];
  editorSession = false;
  tab = "projects";
  saveState = "Чернетка · до першої зміни";
  sel = 3;
  render();
}
if (typeof window!=="undefined") window.addEventListener("beforeunload", e=>{
  if(!hosted&&(offlineWrites.size||offlineFailures.size)){
    e.preventDefault();e.returnValue=true;
  }
});
function save() {
  if (!editorSession) return;
  if (hosted) return localDesk.schedule();
  let item = {
    id: p.id,
    x: copy(p),
    history: copy(history.slice(-12)),
    updated: Date.now(),
  };
  projects = [item, ...projects.filter((o) => o.id !== p.id)];
  saveState = "Збереження…";
  scheduleProjectWorker(item);
  const writing = put("music", item)
    .then(() => {offlineFailures.delete(item.id);if(p.id===item.id)status("Збережено");})
    .catch(() => {offlineFailures.add(item.id);if(p.id===item.id)status("Не збережено · експортуйте JSON");})
    .finally(()=>offlineWrites.delete(writing));
  offlineWrites.add(writing);
  return writing;
}
function status(s) {
  saveState = s;
  if ($("save")) $("save").textContent = tr(s);
}
function creationStamp(){return {id:p.id,rev,state:JSON.stringify(p),user:hosted?localDesk.profile()?.id:null};}
function creationCurrent(s){return !!s&&editorSession&&tab==="studio"&&rec?.state!=="recording"&&s.id===p.id&&s.rev===rev&&s.state===JSON.stringify(p)&&s.user===(hosted?localDesk.profile()?.id:null);}
function requireCreationSource(s){
  if(!creationCurrent(s))throw Error(tr("Проєкт змінився. Підготуйте новий план."));
}
async function saveGeneratedProject(x,source){
  requireCreationSource(source);
  if(hosted)return localDesk.saveOriginal(x,source);
  await Promise.all([...offlineWrites]);
  requireCreationSource(source);
  if(offlineFailures.has(source.id))throw Error(language==="en"?"Save or back up the current project first.":"Спочатку збережи поточний проєкт або зроби резервну копію.");
  const item={id:x.id,x:copy(x),history:[],updated:Date.now()};
  await put("music",item);
  projects=[item,...projects.filter(o=>o.id!==x.id)];
  const result={id:x.id,name:x.name,opened:false};
  if(creationCurrent(source)){
    message="";saveState="Збережено";
    switchTo(x,[],false);result.opened=true;
  }else if(tab==="projects")render();
  return result;
}
function switchTo(x, h = [], persist = true) {
  drawer = mobileOpen = false;
  stopSound();
  armedTrack=null;
  resetSessionView();
  zoom = 1;
  panelState = "both";
  loopMode = "project";
  resetPick();
  stop();
  masterEdit = false;
  bar = cursor = 0;
  p = x;
  editorSession = true;
  history = h;
  future = [];
  proposal = null;
  focused = null;
  sel = 3;
  clipIndex = 0;
  tab = "studio";
  pane = "notes";
  scope = "all";
  rev++;
  if (persist) save();
  render();
}
function commit(label, fn, keep = false) {
  let before = copy(p);
  if (!keep) stop(false);
  try {
    fn();
    p.log = [
      ...p.log.slice(-99),
      new Date().toLocaleTimeString(locale()) + " · " + label,
    ];
    history.push({ label, x: before });
    if (history.length > 18) history.shift();
    future = [];
    rev++;
    proposal = null;
    if (focused === null) resetPick();
    save();
    if (!keep) render();
    else {
      updateUndo();
      if (document.querySelector("#talk .bubble") && !message) drawProducer();
    }
  } catch (e) {
    p = before;
    fail(e);
  }
}
function recall(i = history.length - 1, redo = false) {
  resetPick();
  focused = null;
  let a = redo ? future : history,
    b = redo ? history : future;
  if (!a.length) return;
  stop(false);
  let h = redo ? a.pop() : a.splice(i)[0];
  b.push({ label: h.label, x: copy(p) });
  p = h.x;
  bar = Math.min(bar, bars(p) - 1);
  cursor = bar * 16;
  sel = Math.min(sel, p.tracks.length - 1);
  rev++;
  proposal = null;
  focused = null;
  save();
  render();
}
function projectData(x) {
  let ids = uniq(
    x.tracks
      .flatMap((t) => [
        ...idsOf(t),
        ...t.takes.map((n) => n.src),
        ...Object.values(t.map),
        t.sample,
      ])
      .filter((i) => i && i.startsWith("u")),
  );
  return { ...x, assets: ids.map((i) => bank[i]) };
}
function projectFile(x) {
  return JSON.stringify(projectData(x));
}
const isNote = (n) =>
  n &&
  Number.isInteger(n.n) &&
  n.n >= 0 &&
  n.n < 128 &&
  Number.isFinite(n.s) &&
  n.s >= 0 &&
  n.s < 8192 &&
  Number.isFinite(n.d) &&
  n.d > 0 &&
  n.d <= 8192 &&
  Number.isFinite(n.v) &&
  n.v > 0 &&
  n.v <= 1;
async function fromJSON(obj) {
  if (
    !Array.isArray(obj.tracks) ||
    obj.tracks.length < 6 ||
    obj.tracks.length > 80 ||
    !(obj.mode in scale) ||
    !Number.isInteger(obj.key) ||
    obj.key < 0 ||
    obj.key > 11 ||
    !Number.isFinite(obj.bpm) ||
    obj.bpm < 35 ||
    obj.bpm > 300
  )
    throw Error(tr("Невірний проєкт"));
  let old = !obj.v,
    base = projectBase(num(obj.style, 0, 14) | 0, obj.seed >>> 0, false, {}),
    x = {
      ...base,
      ...obj,
      id: uid(),
      name: String(obj.name).slice(0, 140) + tr(" · копія"),
      v: 2,
      log: [tr("Імпорт проєкту")],
    };
  delete x.assets;
  delete x.history;
  x.seed = base.seed;
  x.style = base.style;
  if (
    ![x.harm, x.groove, x.scheme, x.form, x.kit, x.variant].every(
      Number.isInteger,
    ) ||
    !Array.isArray(x.dna) ||
    !x.dna.every(Number.isFinite) ||
    !Array.isArray(x.log) ||
    !Object.hasOwn(scale, x.mode)
  )
    throw Error(tr("Параметри проєкту"));
  if (!Number.isFinite(x.swing)) x.swing = 0;
  x.master.vol = num(x.master.vol, 0, 1.35, 0.86);
  x.master.pan = 0;
  x.master.cut = 20000;
  for (let k of ["scheme", "style", "form", "variant", "harm", "groove", "kit"])
    if (x[k] < 0 || x[k] > 100000) throw Error(tr("Параметри поза межами"));
  if (
    !styleNames[x.style] ||
    !schemeNames[x.scheme] ||
    !progress[x.harm] ||
    !grooves[x.groove]
  )
    throw Error(tr("Невідома схема"));

  let start = 0;
  x.sections = obj.sections.map((z) => {
    let id = old ? String(z.name)[0] : z.id;
    if (
      !Object.hasOwn(sectionNames, id) ||
      !Number.isInteger(z.bars) ||
      z.bars <= 0
    )
      throw Error(tr("Секції пошкоджено"));
    let a = { id, start, bars: z.bars };
    if (z.plain === true) a.plain = true;
    if(typeof z.title==="string")a.title=z.title.slice(0,50);
    start += z.bars;
    return a;
  });
  if (start < 1 || start > 512) throw Error(tr("Довжина поза межами"));
  let remap = {};
  for (let a of obj.assets || []) {
    if (!a || typeof a.audio !== "string") throw Error(tr("Пошкоджене аудіо"));
    let e = await addAsset(String(a.name), bytes(a.audio), {online:onlineMeta(a.online)});
    e.bpm = num(a.bpm, 0, 240);
    e.n = num(a.n, 0, 127) | 0;
    e.tags = String(a.tags || "");
    if (db) await put("audio", e);
    remap[a.id] = e.id;
  }
  const ref = (id) => remap[id] || id;
  function checkNote(n) {
    if (!isNote(n) || n.s >= start * 16) throw Error(tr("Некоректна нота"));
    if (n.src) {
      for(const f of ["fadeIn","fadeOut"])if(n[f]!==undefined)n[f]=num(n[f],0,30);
      n.shift = num(n.shift, -24, 24, 0);
      n.src = ref(n.src);
      if (!Object.hasOwn(bank, n.src)) throw Error(tr("Немає семпла"));
    }
    return n;
  }
  const rack = (r) =>
    r
      .filter((f) => Object.hasOwn(fxnames, f.id))
      .map(f=>({
        ...fx(f.id,num(f.v,f.id==='eq'?-12:0,f.id==='eq'?12:1)),
        on:f.on!==false,
        ...(f.id==='eq8'?{gains:Array.from({length:8},(_,i)=>num(f.gains?.[i],-12,12,0))}:{})
      }));
  x.tracks = obj.tracks.map((t, i) => {
    let a = old
      ? {
          ...base.tracks[Math.min(i, 6)],
          ...t,
          inst: i === 0 ? "drum" : i === 5 ? "audio" : "synth",
          rack: [
            fx("eq", 0),
            fx("drive", t.drive),
            fx("verb", t.verb),
            fx("delay", t.delay),
          ],
        }
      : t;
    if (
      !Object.hasOwn(instruments, a.inst) ||
      !waveforms.includes(a.wave) ||
      !waveforms.includes(a.second) ||
      !Number.isInteger(a.kind) ||
      a.kind < 0 ||
      a.kind > 7
    )
      throw Error(tr("Інструмент"));
    a.name = String(t.name ?? (a.inst === "audio" ? tr("Аудіо") : a.name ?? instruments[a.inst]));
    a.auto = Object.fromEntries(
      Object.entries(a.auto || {}).map(([k, v]) => [k, num(v, 0, 1.5, 1)]),
    );
    a.vol = num(a.vol, 0, 1.35);
    a.pan = num(a.pan, -1, 1);
    a.cut = num(a.cut, 100, 20000);
    a.detune = num(a.detune, 0, 35);
    if(a.soundProfile!==undefined&&!soundProfiles.includes(a.soundProfile))delete a.soundProfile;
    a.attack = num(a.attack, 0.001, 1);
    a.release = num(a.release, 0.01, 4);
    a.duck = num(a.duck, 0, 1);
    if (a.inst === "drum") a.mix = num(a.mix, 0, 1, 0.6);
    a.notes = a.notes.map(checkNote);
    a.takes = (a.takes || []).map(checkNote);
    a.rack = rack(a.rack);
    for (let n in a.map) {
      if (!/^\d+$/.test(n) || +n > 127) throw Error(tr("Мапа MIDI"));
      a.map[n] = ref(a.map[n]);
    }
    if (a.sample) a.sample = ref(a.sample);
    if (idsOf(a).some((id) => !Object.hasOwn(bank, id)))
      throw Error(tr("Невідомий семпл"));
    return a;
  });
  if (old) {
    let t = track(5, tr("Перкусія"), "drum");
    t.mix = 0.8;
    t.map = kit(3);
    x.tracks.splice(5, 0, t);
  }
  x.master.rack = rack(x.master.rack);
  if(x.master.processing&&!validMasterProcessing(x.master.processing))delete x.master.processing;
  return x;
}
function midiProject(data, name) {
  let { out, bpm, length } = readMidi(data),
    x = blankProject(Math.max(6, Math.ceil(length / 16)));
  x.bpm = num(bpm, 40, 260);
  x.name = name;
  let used = new Set();
  for (let a of out) {
    let i = defaultRoles.findIndex((name, i) =>
      !used.has(i) && (name === a.name || english[name] === a.name));
    if (i < 0)
      i = [0, 1, 2, 3, 4, 5].find(
        (i) => !used.has(i) && (x.tracks[i].inst === "drum") === a.dr,
      );
    if (i == null) {
      i = x.tracks.length;
      x.tracks.push(track(a.dr ? 0 : 3, a.name, a.dr ? "drum" : "synth"));
    }
    used.add(i);
    let t = x.tracks[i];
    t.notes = a.notes;
    t.name = a.name;
    if (a.dr) {
      t.mix = 0.4;
      t.map = kit(3);
    } else t.inst = "synth";
  }
  return x;
}
async function addAsset(name, data, options={}) {
  let e = {
    name,
    cat: "Власні",
    id: "u" + uid(),
    n: options.n??60,
    bpm: 0,
    audio: b64(data),
  };
  if(options.tags)e.tags=options.tags;
  if(options.online)e.online=options.online;
  // Remote import validates the captured destination before touching the bank.
  if(options.valid&&!options.valid())return null;
  bank[e.id] = e;
  try {
    if(options.buffer)decoded.set(e.id,Promise.resolve(options.buffer));
    else await decode(e.id);
  } catch (err) {
    delete bank[e.id];
    throw err;
  }
  try {
    await put("audio", e);
  } catch {
    notify(tr("Аудіо в пам’яті. Збережіть JSON"));
  }
  return e;
}
async function importFiles(input) {
  let files = Array.from(input.files);
  input.value = "";
  if(!files.length) return;
  if(rec?.state==="recording")return notify(tr("Завершіть запис"));
  if(hosted)await localDesk.flush();
  // Imports initiated from the home screen never modify the last open project.
  if(tab==="projects" && files.some(f=>!/\.(json|midi?)$/i.test(f.name))){
    message="";
    saveState="Чернетка · до першої зміни";
    switchTo(blankProject(),[],false);
  }
  let count = 0,
    skips = 0;
  for (let f of files) {
    let data = new Uint8Array(await f.arrayBuffer());
    if (/\.json$/i.test(f.name)) {
      switchTo(await fromJSON(JSON.parse(new TextDecoder().decode(data))));
      continue;
    }
    if (/\.midi?$/i.test(f.name)) {
      switchTo(midiProject(data, f.name));
      continue;
    }
    if (/\.zip$/i.test(f.name)) {
      let size = 0;
      let items = fflate.unzipSync(data, {
        filter: (f) =>
          /\.(mp3|wav|flac|ogg|m4a)$/i.test(f.name) &&
          (size += f.originalSize) < 180e6,
      });
      for (let [name, v] of Object.entries(items))
        try {
          await addAsset(name, v);
          count++;
        } catch {
          skips++;
        }
      tab = "library";
      soundMode="local";
      query = loopMood = "";
      cat = "Власні";
      favOnly = false;
      render();
      continue;
    }
    if(/\.(mp4|mov|webm)$/i.test(f.name)){
      const buffer=await context().decodeAudioData(data.buffer);
      data=new Uint8Array(audioWav(buffer,16));
    }
    let e = await addAsset(f.name, data);
    count++;
    if (tab === "library") {
      soundMode="local";
      query = loopMood = "";
      cat = "Власні";
      favOnly = false;
      render();
    } else await place(e.id);
  }
  if (count || skips) notify(tr("Додано ") + count + tr(" · пропущено ") + skips);
}
let rec, stream, latency, armedTrack;
async function record() {
  if (rec?.state === "recording") {
    rec.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error(tr("Для мікрофона відкрийте localhost або HTTPS"));
  const target=p.tracks.includes(armedTrack)?armedTrack:
    current().inst==="audio"?current():p.tracks.find(t=>t.kind===6&&t.inst==="audio");
  if(target?.lock) return notify(tr("Доріжку заблоковано"));
  let id = p.id,
    at = bar * 16;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      autoGainControl: false,
      noiseSuppression: false,
    },
  });
  try {
    let c = context();
    latency =
      1000 *
      ((stream.getAudioTracks()[0].getSettings().latency || 0) +
        (c.baseLatency || 0) +
        (c.outputLatency || 0));
    let data = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => data.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      stop();
      render();
      try {
        let e = await addAsset(
          tr("Дубль ") + new Date().toLocaleTimeString(locale()),
          new Uint8Array(await new Blob(data).arrayBuffer()),
        );
        if (id === p.id) await place(e.id, at, true, {},target);
      } catch (e) {
        fail(e);
      }
    };
    rec.start();
    render();
    play(p, at).catch(fail);
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
}
async function place(id, s = bar * 16, take = false, options = {}, target=current(), valid=()=>true) {
  const project=p;
  let e = bank[id],
    b = await decode(id),
    n = {
      n: 60,
      s,
      d: e.bpm ? 16 : b.duration / unit(p),
      v: 0.94,
      src: id,
      sync: !!e.bpm,
      shift: e.bpm && e.n != null ? ((p.key - (e.n % 12) + 18) % 12) - 6 : 0,
      ...options,
    };
  if (project!==p||!valid()) return;
  if (target?.lock) return notify(tr("Доріжку заблоковано"));
  commit(tr("Аудіо · ") + e.name, () => {
    sel = p.tracks.indexOf(target);
    if (sel < 0 || p.tracks[sel].inst !== "audio" || p.tracks[sel].lock) {
      if (p.tracks.length>=80) throw Error(tr("Досягнуто 80 доріжок"));
      sel = p.tracks.length;
      p.tracks.push(track(take ? 6 : 7, take ? tr("Вокал") : tr(e.cat || "Аудіо"), "audio"));
    }
    let t = p.tracks[sel];
    if (take) {
      for (const old of t.notes.filter(a=>a.s===s))
        if (!t.takes.some(a=>a.src===old.src)) t.takes.push(copy(old));
      t.takes.push(copy(n));
      t.notes = t.notes.filter((a) => a.s !== s);
    }
    if (n.s + n.d > bars(p) * 16) {
      let len = Math.ceil((n.s + n.d) / 16);
      if (len > 512) throw Error(tr("Довше ніж 512 тактів"));
      p.sections.at(-1).bars += len - bars(p);
    }
    clipIndex = t.notes.push(n) - 1;
    tab = "studio";
    pane = "audio";
    focused = null;
  });
  if ($("arr")) document.querySelectorAll(".trackPick")[sel]?.scrollIntoView({block:"nearest"});
}
