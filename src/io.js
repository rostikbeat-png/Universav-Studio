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
let projectWorkerRequest = 0, projectWorkerItem = null;
// Sending copies the project and its history, so it waits for a free moment and sends only the latest state.
function scheduleProjectWorker(item) {
  if (!projectWorker) return;
  const waiting = projectWorkerItem;
  projectWorkerItem = item;
  if (waiting) return;
  (globalThis.requestIdleCallback ?? setTimeout)(() => {
    const { x: project, history } = projectWorkerItem;
    projectWorkerItem = null;
    projectWorker.postMessage({ id: ++projectWorkerRequest, project, history });
  });
}
function readMidi(bytes) {
  return parseMidi(bytes, tr);
}
const hosted = document.documentElement.hasAttribute("data-local");
const editorSelection = createEditorSelection();
const editHistory = createEditHistory();
const editorNavigation = createEditorNavigation();
for (const name of ["tab", "pane", "bar", "scope", "panelState"]) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get: () => editorNavigation[name],
    set: value => { editorNavigation[name] = value; },
  });
}
// Temporary read aliases for legacy scripts. Only the store publishes them.
const documentStore = createDocumentStore(editHistory, (project, revision) => {
  p = project;
  rev = revision;
});
let db,
  projects = [],
  p,
  offlineWrites = new Set(),
  offlineQueue = new Map(),
  offlineWriting = null,
  offlineCopies = new Map(),
  saveNotice = null,
  offlineFailures = new Set(),
  draft = "",
  proposal = null,
  rev = 0,
  saveState = "Збереження…",
  message = "";
// Told which steps of the history undo and redo moved, see producer-talk.js.
let recalled = null;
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
const projectRows = createProjectRows(() => store("music", "readwrite"));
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
  documentStore.close(blankProject());
  tab = "projects";
  saveState = "Чернетка · до першої зміни";
  editorSelection.track = 3;
  render();
  checkStorage();
}
if (typeof window!=="undefined") {
  window.addEventListener("beforeunload", e=>{
    if(!hosted&&(offlineWrites.size||offlineFailures.size)){
      e.preventDefault();e.returnValue=true;
    }
  });
  if(!hosted)for(const name of ["focus","pageshow"])window.addEventListener(name,()=>syncOffline().catch(()=>{}));
}
function save() {
  if (!documentStore.active) return;
  if (hosted) return localDesk.schedule();
  const item = activeRow();
  listRow(item);
  saveState = "Збереження…";
  scheduleProjectWorker(item);
  offlineQueue.set(item.id, item);
  if (!offlineWriting) {
    const writing = offlineWriting = writeOffline();
    offlineWrites.add(writing);
    writing.finally(() => offlineWrites.delete(writing));
  }
  return offlineWriting;
}
function activeRow() {
  const project = documentStore.project;
  return {id:project.id, ...editHistory.forSave(project), updated:Date.now(), stamp:uid()};
}
function listRow(row) {
  projects = projects.filter(o => o.id !== row.id);
  archived = archived.filter(o => o.id !== row.id);
  (row.removed ? archived : projects).unshift(row);
}
// One write at a time. Only the latest state of each project waits for its turn.
async function writeOffline() {
  try {
    while (offlineQueue.size) {
      const [id, item] = offlineQueue.entries().next().value;
      offlineQueue.delete(id);
      try {
        const other = await projectRows.write(item);
        if (other) { await keepBothOffline(item, other); continue; }
        offlineFailures.delete(id);
        if (documentStore.project.id === id && !offlineQueue.has(id)) status("Збережено");
        if (offlineCopies.has(id)) {
          showSaveNotice({...offlineCopies.get(id), copy:item.x.name});
          offlineCopies.delete(id);
        }
        if (!storagePersistent && !storageAsked) checkStorage(true);
      } catch {
        offlineFailures.add(id);
        if (documentStore.project.id === id) status("Не збережено · експортуйте JSON");
      }
    }
  } finally { offlineWriting = null; }
}
// The project title lives in the transport bar.
function refreshIdentity() {
  document.querySelector("studio-transport")?.refresh();
  transportUI();
}
const conflictName = name => name.slice(0, 130) + tr(" · копія");
// Another tab saved this project after this tab had opened it. The stored version keeps
// its place, the work of this tab goes on as a separate project.
async function keepBothOffline(item, other) {
  await loadRowAudio([other]).catch(() => {});
  const id = uid();
  let mine;
  if (documentStore.active && documentStore.project.id === item.id) {
    documentStore.fork(id, conflictName);
    mine = activeRow();
    refreshIdentity();
  } else {
    mine = {...(offlineQueue.get(item.id) ?? item), id, stamp:uid()};
    for (const x of [mine.x, ...mine.history.map(entry => entry.x)]) {
      x.id = id;
      x.name = conflictName(x.name);
    }
  }
  offlineQueue.delete(item.id);
  offlineFailures.delete(item.id);
  listRow(other);
  listRow(mine);
  offlineQueue.set(id, mine);
  offlineCopies.set(id, {original:other.x.name, removed:!!other.removed});
  if (tab === "projects") render();
}
// Recordings added in another tab are in the database, but not in the memory of this one.
async function loadRowAudio(rows) {
  const missing = new Set(rows.flatMap(row => [...projectAssetIds(row.x, idsOf)]).filter(id => !bank[id]));
  for (const id of missing) {
    const asset = await request(store("audio").get(id));
    if (asset) bank[id] = asset;
  }
}
// Changes the stored version of a project from the list and keeps the list current.
async function changeRow(id, edit) {
  await Promise.all([...offlineWrites]);
  const item = [...projects, ...archived].find(o => o.id === id);
  const next = await projectRows.update(id, stored => {
    const current = !stored || rowStamp(stored) === rowStamp(item) || projectRows.based(stored) ? item : stored;
    return {...edit(current), stamp:uid()};
  });
  await loadRowAudio([next]);
  listRow(next);
  return next;
}
function editorIdle() {
  return !playing && rec?.state !== "recording" && tab === "studio" && !$("modal").open &&
    !document.querySelector("input:focus,select:focus,textarea:focus,[contenteditable]:focus") &&
    !document.hidden && !busy && !proposal && !document.querySelector(".moving");
}
function adoptVersion(project, history = []) {
  const selected = editorSelection.track, position = bar;
  switchTo(project, history, false);
  focusTrack(Math.min(selected, p.tracks.length - 1), Math.min(position, bars(p) - 1));
  notify(txt("Отримано зміни з іншої сесії", "Updated from another session"));
}
// Shows what other tabs saved. Never touches a document with unsaved work.
async function syncOffline() {
  if (hosted || !db || offlineWriting) return;
  if (tab === "projects") {
    const rows = await request(store("music").getAll());
    if (offlineWriting || tab !== "projects" || $("modal").open) return;
    const known = new Map([...projects, ...archived].map(row => [row.id, row]));
    if (rows.length === known.size && rows.every(row => known.has(row.id) && rowStamp(row) === rowStamp(known.get(row.id)))) return;
    await loadRowAudio(rows);
    if (offlineWriting) return;
    const fresh = rows.map(row => offlineFailures.has(row.id) ? known.get(row.id) : row);
    fresh.push(...[...known.values()].filter(row => offlineFailures.has(row.id) && !rows.some(o => o.id === row.id)));
    fresh.sort((a, b) => (b.updated || 0) - (a.updated || 0));
    projects = fresh.filter(row => !row.removed);
    archived = fresh.filter(row => row.removed);
    if (tab === "projects") render();
    return;
  }
  const project = documentStore.project, stamp = documentStore.revision;
  const idle = () => documentStore.active && documentStore.project === project && documentStore.revision === stamp &&
    !offlineWriting && !offlineFailures.has(project.id) && editorIdle();
  if (!idle()) return;
  const row = await request(store("music").get(project.id));
  if (!row || row.removed || projectRows.based(row)) return;
  await loadRowAudio([row]);
  if (!idle()) return;
  projectRows.opened(row);
  listRow(row);
  adoptVersion(copy(row.x), copy(row.history));
  status("Збережено");
}
function showSaveNotice(notice) {
  saveNotice = notice;
  paintSaveNotice();
}
// Stays on screen until the user closes it and follows the language of the interface.
function paintSaveNotice() {
  let box = $("saveNotice");
  if (!saveNotice) return box?.remove();
  if (!box) {
    box = document.createElement("div");
    box.id = "saveNotice";
    box.setAttribute("role", "alert");
    document.body.append(box);
  }
  const {original, copy:own, removed} = saveNotice;
  const place = "«" + esc(original) + "»" + (removed ? txt(" (у кошику)", " (in the trash)") : "");
  box.innerHTML = "<b>" + txt("Проєкт змінено в іншій вкладці", "This project was changed in another tab") + "</b><p>" +
    txt("Обидві версії збережено. Зміни з іншої вкладки: " + place + ". Зміни з цієї вкладки: «" + esc(own) + "».",
      "Both versions are saved. Changes from the other tab: " + place + ". Changes from this tab: «" + esc(own) + "».") +
    "</p>" + btn(txt("Зрозуміло", "Got it"), "showSaveNotice(null)", "primary");
}
// Without persistent storage the browser may delete offline projects when space is low.
let storagePersistent = null, storageAsked = false;
async function checkStorage(ask = false) {
  if (hosted) return;
  try {
    storagePersistent = !!(await navigator.storage.persisted());
    if (!storagePersistent && ask && !storageAsked) {
      storageAsked = true;
      storagePersistent = !!(await navigator.storage.persist());
    }
  } catch { storagePersistent = false; }
  if ($("storageNote")) $("storageNote").textContent = storageText();
}
function storageText() {
  if (storagePersistent === null) return "";
  return storagePersistent
    ? txt("Сховище постійне: браузер не видалить проєкти без вашої дії.", "Storage is persistent: the browser will not delete projects by itself.")
    : txt("Браузер може очистити це сховище, якщо бракуватиме місця. Регулярно експортуйте JSON.", "The browser may clear this storage when space is low. Export JSON regularly.");
}
function status(s) {
  saveState = s;
  if ($("save")) $("save").textContent = tr(s);
}
function creationStamp(){const project=documentStore.project;return {id:project.id,rev:documentStore.revision,state:JSON.stringify(project),user:hosted?localDesk.profile()?.id:null};}
function creationCurrent(s){const project=documentStore.project;return !!s&&documentStore.active&&tab==="studio"&&rec?.state!=="recording"&&s.id===project.id&&s.rev===documentStore.revision&&s.state===JSON.stringify(project)&&s.user===(hosted?localDesk.profile()?.id:null);}
function requireCreationSource(s){
  if(!creationCurrent(s))throw Error(tr("Проєкт змінився. Підготуйте новий план."));
}
async function saveGeneratedProject(x,source){
  requireCreationSource(source);
  if(hosted)return localDesk.saveOriginal(x,source);
  await Promise.all([...offlineWrites]);
  requireCreationSource(source);
  if(offlineFailures.has(source.id))throw Error(language==="en"?"Save or back up the current project first.":"Спочатку збережи поточний проєкт або зроби резервну копію.");
  const item={id:x.id,x:copy(x),history:[],updated:Date.now(),stamp:uid()};
  await projectRows.write(item);
  listRow(item);
  const result={id:x.id,name:x.name,opened:false};
  if(creationCurrent(source)){
    message="";saveState="Збережено";
    switchTo(x,[],false);result.opened=true;
  }else if(tab==="projects")render();
  return result;
}
function resetEditorView() {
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
  proposal = null;
  editorSelection.reset(3);
  producerTalk.forget();
  tab = "studio";
  pane = "notes";
  scope = "all";
}
function closeProject() {
  resetEditorView();
  documentStore.close(blankProject());
  navTo("projects");
}
function switchTo(x, h = [], persist = true) {
  resetEditorView();
  documentStore.open(x, h);
  if (persist) save();
  render();
}
function commit(label, fn, keep = false, replacement) {
  if (!keep) stop(false);
  try {
    const line = new Date().toLocaleTimeString(locale()) + " · " + label;
    documentStore.edit(label, fn, line, replacement);
  } catch (e) {
    fail(e);
    return;
  }
  publishEdit(keep);
}

// Once a revision has been published, neither persistence nor rendering can
// roll back just the document and leave history pointing at another version.
function publishEdit(keep) {
  proposal = null;
  if (editorSelection.note === null) resetPick();
  try {
    save();
  } catch (e) {
    if (!hosted) offlineFailures.add(documentStore.project.id);
    status("Не збережено · експортуйте JSON");
    fail(e);
  }
  try {
    if (!keep) render();
    else {
      updateUndo();
      studioBridge.notify();
      if (document.querySelector("#talk .bubble") && !message) drawProducer();
    }
  } catch (e) {
    fail(e);
  }
}
function recall(i, redo = false) {
  const steps = redo ? editHistory.future.slice(-1) : editHistory.past.slice(i ?? -1);
  if (!documentStore.restore(i, redo)) return;
  recalled?.(steps, redo);
  stop(false);
  const project=documentStore.project;
  bar = Math.min(bar, bars(project) - 1);
  cursor = bar * 16;
  editorSelection.afterRestore(project.tracks);
  publishEdit(false);
}
function projectData(x) {
  return projectWithAssets(x, bank, idsOf);
}
function projectFile(x) {
  return JSON.stringify(projectData(x));
}
async function fromJSON(obj) {
  const prepared = prepareProjectImport(obj, {
    scale, sectionNames, styleNames, schemeNames, progress, grooves, projectBase, uid, num, tr,
  });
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
  return finishProjectImport(prepared, remap, {
    bank, num, tr, fx, fxnames, instruments, waveforms, soundProfiles,
    idsOf, track, kit, validMasterProcessing,
  });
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
let rec, stream, latency, armedTrack, arming = false;
async function record() {
  if (rec?.state === "recording") {
    rec.stop();
    return;
  }
  if (arming) return;
  arming = true;
  try {
    await startRecording();
  } finally {
    arming = false;
  }
}
// When a moment of the audio clock leaves the speakers, in seconds of performance.now().
function heardAt(c, time) {
  const out = c.getOutputTimestamp?.();
  if (out?.performanceTime > 0 && out.contextTime > 0) return out.performanceTime / 1000 + time - out.contextTime;
  return performance.now() / 1000 + time - c.currentTime + (c.baseLatency || 0) / 2 + (c.outputLatency || 0);
}
// A short extra recording that only helps to find where the file of the take begins.
function startProbe(source) {
  let recorder, done;
  const data = [];
  try {
    recorder = new MediaRecorder(source);
    recorder.ondataavailable = (e) => data.push(e.data);
    done = new Promise((ok) => (recorder.onstop = ok));
  } catch {}
  return {
    start() {
      try {
        recorder.start();
        setTimeout(() => recorder.state === "recording" && recorder.stop(), 700);
      } catch { recorder = null; }
    },
    async sameAs(sound) {
      if (!recorder) return false;
      try {
        if (recorder.state === "recording") recorder.stop();
        // A probe that never answers must not hold back the take.
        if (!await Promise.race([done, new Promise((ok) => setTimeout(ok, 2000, false))])) return false;
        const probe = await context().decodeAudioData(await new Blob(data).arrayBuffer());
        return sameStart(probe.getChannelData(0), sound.getChannelData(0));
      } catch { return false; }
    },
  };
}
async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error(tr("Для мікрофона відкрийте localhost або HTTPS"));
  const project=documentStore.project;
  const target=project.tracks.includes(armedTrack)?armedTrack:
    project.tracks[editorSelection.track]?.inst==="audio"?project.tracks[editorSelection.track]:project.tracks.find(t=>t.kind===6&&t.inst==="audio");
  if(target?.lock) return notify(tr("Доріжку заблоковано"));
  let id = project.id,
    at = bar * 16;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      autoGainControl: false,
      noiseSuppression: false,
    },
  });
  try {
    let c = context(), beat = null;
    const input = stream.getAudioTracks()[0].getSettings().latency || 0;
    latency = 1000 * (input + (c.baseLatency || 0) + (c.outputLatency || 0));
    // The clock and the first microphone blocks must be running before the file starts.
    await new Promise((done) => setTimeout(done, 200));
    let data = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => data.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      stop();
      render();
      try {
        const file = new Uint8Array(await new Blob(data).arrayBuffer());
        let e = await addAsset(
          tr("Дубль ") + new Date().toLocaleTimeString(locale()),
          file,
        );
        // The file starts before the first beat. Hide that part, so the clip stays on the bar line.
        const sound = await decode(e.id), length = sound.duration,
          same = await Promise.all(probes.map((probe) => probe.sameAs(sound))),
          lead = beat === null ? 0 : takeLead({ file: blockStart(starts, same), beat, input, codec: codecDelay(file, length) });
        // A save conflict during the take gives the same document a new id.
        if (project === documentStore.project || id === documentStore.project.id) await place(e.id, at, true, lead > 0 && lead < length - .05 ? { from: lead } : {}, target);
      } catch (e) {
        fail(e);
      }
    };
    const probes = [1, 2, 3].map(() => startProbe(stream)), starts = [];
    for (const recorder of [...probes, rec]) {
      while (starts.length && performance.now() / 1000 < starts.at(-1) + PROBE_STEP);
      starts.push(performance.now() / 1000);
      recorder.start();
    }
    render();
    play(p, at).then(() => {
      if (live?.x === project) beat = heardAt(c, live.when + live.bus.delay);
    }).catch(fail);
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
}
async function place(id, s = bar * 16, take = false, options = {}, target=current(), valid=()=>true) {
  const project=documentStore.project;
  let e = bank[id],
    b = await decode(id),
    n = {
      n: 60,
      s,
      d: e.bpm ? 16 : (b.duration - (options.from || 0)) / unit(project),
      v: 0.94,
      src: id,
      sync: !!e.bpm,
      shift: e.bpm && e.n != null ? ((project.key - (e.n % 12) + 18) % 12) - 6 : 0,
      ...options,
    };
  if (project!==documentStore.project||!valid()) return;
  if (target?.lock) return notify(tr("Доріжку заблоковано"));
  commit(tr("Аудіо · ") + e.name, () => {
    editorSelection.track = p.tracks.indexOf(target);
    if (editorSelection.track < 0 || p.tracks[editorSelection.track].inst !== "audio" || p.tracks[editorSelection.track].lock) {
      if (p.tracks.length>=80) throw Error(tr("Досягнуто 80 доріжок"));
      editorSelection.track = p.tracks.length;
      p.tracks.push(track(take ? 6 : 7, take ? tr("Вокал") : tr(e.cat || "Аудіо"), "audio"));
    }
    let t = p.tracks[editorSelection.track];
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
    editorSelection.clip = t.notes.push(n) - 1;
    tab = "studio";
    pane = "audio";
    editorSelection.note = null;
  });
  if ($("arr")) document.querySelectorAll(".trackPick")[editorSelection.track]?.scrollIntoView({block:"nearest"});
}
