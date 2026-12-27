const paths = {
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  scissors2: "M3 3h7v7M14 14h7v7",
  moon2: "M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z",

  logo: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  play: "M6 4l13 8-13 8Z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  stop: "M5 5h14v14H5Z",
  rec: "M12 5a7 7 0 1 1 0 14 7 7 0 1 1 0-14",
  next: "M19 5v14M5 5l11 7-11 7z",
  back: "M5 5v14M19 5L8 12l11 7z",
  loop: "M18 2l3 3-3 3M3 11V9q0-4 4-4h14M6 22l-3-3 3-3m15-3v2q0 4-4 4H3",
  metro: "M3 21h18L15 3H9L3 21zm9-4L21 6M6 15h12",
  undo: "M8 4L3 9l5 5M3 9h11a6 6 0 0 1 0 12h-2",
  redo: "M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h2",
  folder: "M2 5h8l2 3h10v12H2z",
  export: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  studio: "M3 4h10v4H3zM9 10h12v4H9zM3 16h13v4H3z",
  lib: "M3 4v16m5-16v16m5-16v16m3-16 5 16",
  spark:
    "M10 4l2.7 7.3L20 14l-7.3 2.7L10 24l-2.7-7.3L0 14l7.3-2.7zM19 1v7m-3.5-3.5h7",
  mix: "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z",
  plus: "M4 12h16M12 4v16",
  close: "M5 5l14 14M5 19 19 5",
  pen: "M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4",
  keys: "M2 5h20v14H2zM7 5v14m5-14v14m5-14v14M6 6h2v7H6zm10 0h2v7h-2z",
  bass: "M3 12q4-16 9 0t9 0",
  note: "M9 17V5l12-2v12M9 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m12-2a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  drum: "M3 10Q12 6 21 10v9q-9 4-18 0zM3 10q9 5 18 0M5 2l8 6m6-6-4 4M6 12l3 8 4-7 4 7 2-8",
  waves: "M2 7q5-5 10 0t10 0M2 12q5-5 10 0t10 0M2 17q5-5 10 0t10 0",
  mic: "M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8",
  lock: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4",
  open: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0",
  send: "M5 12l7-7 7 7m-7-7v15",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  text: "M4 6h16M4 12h16M4 18h10",
  audio: "M2 11v2m4-7v12m4-15v18m4-13v8m4-11v14m4-9v4",
  heart: "M12 21L3 12C-2 5 7 0 12 6c5-6 14-1 9 6z",
};
const icon = (k, s = 18) =>
  '<svg aria-hidden="true" width="' +
  s +
  '" height="' +
  s +
  '" viewBox="0 0 24 24" fill="' +
  (["rec", "play", "pause", "stop"].includes(k) ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
  (glyphs[k] || '<path d="' + paths[k] + '"/>') +
  "</svg>";
const btn = (text, action, cls = "", attrs = "") =>
    '<button class="' +
    cls +
    '" onclick="' +
    action +
    '" ' +
    attrs +
    ">" +
    text +
    "</button>",
  ib = (i, tip, action, cls = "ghost", attrs = "") =>
    btn(
      icon(i),
      action,
      "square " + cls,
      'title="' + tip + '" aria-label="' + tip + '" ' + attrs,
    ),
  opts = (a, v) =>
    Object.entries(a)
      .map(
        ([k, s]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (k == v ? "selected" : "") +
          ">" +
          esc(s) +
          "</option>",
      )
      .join(""),
  choose = (a, v, fn, label = tr("Вибір")) =>
    '<select aria-label="' +
    label +
    '" onchange="' +
    fn +
    '">' +
    opts(a, v) +
    "</select>";
const slider = (title, v, min, max, step, fn) =>
  '<label class="slider">' +
  title +
  '<input type="range" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  v +
  '" oninput="this.nextElementSibling.value=this.value" onchange="' +
  fn +
  '"><output>' +
  Number(v.toFixed(2)) +
  "</output></label>";
let toastTimer;
function notify(msg) {
  clearTimeout(toastTimer);
  $("toast").textContent = msg;
  $("toast").className = "visible";
  toastTimer = setTimeout(() => ($("toast").className = ""), 4000);
}
function fail(e) {
  console.error(e);
  let msg = tr(e.message || String(e));
  if ($("modal").open && $("err")) $("err").textContent = msg;
  else notify(msg);
}
function modal(title, code) {
  $("modal").innerHTML =
    '<div class="v"><div class="row spread"><h2>' +
    esc(title) +
    "</h2>" +
    ib("close", tr("Закрити"), "$('modal').close()") +
    "</div>" +
    code +
    '<div class="warn" id="err"></div></div>';
  $("modal").showModal();
}
let side = pref("producerVisible", true),
  mobileOpen = false,
  zoom = 1,
  scrollToBar = false;
function navTo(k) {
  if(k==="projects"&&rec?.state==="recording")return notify(tr("Завершіть запис"));
  if(!editorSession && k!=="projects")return;
  stopSound();
  if(k==="projects"){stop();if(hosted)localDesk.flush().catch(fail);}
  tab = ["studio","library","reference","projects"].includes(k) ? k : "studio";
  drawer = false;
  mobileOpen = false;
  render();
  if(tab==="projects"&&hosted)localDesk.refresh().catch(fail);
}
function producerToggle() {
  tab = "studio";
  drawer = false;
  if (innerWidth <= 1050) {
    side = true;
    mobileOpen = !mobileOpen;
  } else {
    side = !side;
    remember("producerVisible", side);
  }
  render();
}
const toneOptions = () =>
  Object.fromEntries(
    keys.flatMap((k, i) =>
      ["minor", "major"].map((m) => [i + "-" + m, k + " " + mode({ mode: m })]),
    ),
  );
function tempo(v) {
  commit(tr("Темп"), () => {
    let b = num(v, 40, 240);
    for (let t of p.tracks)
      if (t.inst === "audio")
        for (let n of t.notes)
          if (!n.sync) n.d = Math.min(bars(p) * 16 - n.s, (n.d * b) / p.bpm);
    p.bpm = b;
  });
}
function goBar(b) {
  resetPick();
  proposal = null;
  let was = playing;
  stop(false);
  bar = clamp(b, 0, bars(p) - 1);
  cursor = bar * 16;
  focused = null;
  scrollToBar = true;
  render();
  if ($("roll")) {
    $("roll").scrollLeft =
      ((bar - rollA / 16) / (rollB - rollA)) * 16 * $("field").clientWidth;
  }
  if (was) resumeRange();
}
function revealBar() {
  let a = $("arr"),
    w = $("ribbon").offsetWidth / bars(p),
    xx = w * bar;
  if (
    xx < a.scrollLeft ||
    xx + w > a.scrollLeft + a.clientWidth - $("label0").offsetWidth
  )
    a.scrollLeft = Math.max(0, xx - w);
}
function spark(notes, start, end, dr = false) {
  let lo = Math.min(...notes.map((n) => n.n)),
    hi = Math.max(...notes.map((n) => n.n));
  return (
    '<svg viewBox="0 0 160 36" preserveAspectRatio="none">' +
    notes
      .map(
        (n) =>
          '<rect x="' +
          (160 * (n.s - start)) / (end - start) +
          '" y="' +
          (hi === lo ? 16 : 2 + (28 * (hi - n.n)) / (hi - lo)) +
          '" width="' +
          Math.max(
            1.7,
            (160 * Math.min(dr ? 0.65 : n.d, end - n.s)) / (end - start) - 0.5,
          ) +
          '" height="' +
          (dr ? 4 : 3.3) +
          '" rx="1" opacity="' +
          Math.min(0.95, 0.47 + n.v) +
          '" fill="currentColor"/>',
      )
      .join("") +
    "</svg>"
  );
}
function waveSvg(buf) {
  let a = buf.getChannelData(0),
    d = "";
  for (let i = 0; i < 180; i++) {
    let pk = 0;
    for (let j = 0; j < 60; j++)
      pk = Math.max(
        pk,
        Math.abs(a[Math.floor(((i + j / 60) * a.length) / 180)]),
      );
    d += "M" + i + " " + (20 - 19 * pk) + "v" + (38 * pk + 0.5);
  }
  return (
    '<svg viewBox="0 0 180 40" preserveAspectRatio="none"><path stroke="currentColor" stroke-width=".76" d="' +
    d +
    '"/></svg>'
  );
}
function controls(t, i) {
  return (
    btn(
      "M",
      "flip(" + i + ",'mute')",
      "tiny " + (t.mute ? "muted" : ""),
      `title="${tr("Вимкнути звук")}"`,
    ) +
    btn(
      "S",
      "flip(" + i + ",'solo')",
      "tiny " + (t.solo ? "solo" : ""),
      `title="${tr("Соло")}"`,
    ) +
    ib(
      t.lock ? "lock" : "open",
      tr("Захист від продюсера і редагування"),
      "flip(" + i + ",'lock')",
      "tiny " + (t.lock ? "on" : ""),
    )
  );
}
function flip(i, k) {
  commit(
    tr("Доріжка · ") + p.tracks[i].name,
    () => (p.tracks[i][k] = !p.tracks[i][k]),
    true,
  );
  refreshGain();
  render();
}
function refreshGain() {
  if (live?.x === p)
    p.tracks.forEach((t, i) => {
      live.bus.strips[i].vol.gain.setTargetAtTime(
        audible(p, t) ? t.vol : 0,
        ac.currentTime,
        0.01,
      );
      live.bus.strips[i].pan.pan.setTargetAtTime(t.pan, ac.currentTime, 0.01);
    });
}
function focusTrack(i, b = bar, clip = 0) {
  resetPick();
  masterEdit = false;
  sel = i;
  focused = null;
  clipIndex = clip;
  let t = p.tracks[i];
  if (t.inst === "audio") pane = "audio";
  else if (pane === "audio") pane = "notes";
  goBar(b);
  if ($("roll")) $("roll").scrollTop = autoScroll();
}
function promptPanel() {
  modal(
    tr("Бриф проєкту"),
    '<textarea id="veena" style="min-height:320px">' +
      esc(veena()) +
      "</textarea>" +
      btn(tr("Копіювати"), "copyPrompt()", "primary"),
  );
}
async function copyPrompt() {
  let t = $("veena");
  t.select();
  try {
    await navigator.clipboard.writeText(t.value);
    $("err").textContent = tr("Скопійовано");
  } catch {
    $("err").textContent = document.execCommand("copy")
      ? tr("Скопійовано")
      : tr("Натисніть Ctrl+C");
  }
}
document.addEventListener("keydown", (e) => {
  if (
    !p || !editorSession || tab === "projects" ||
    $("modal").open ||
    e.repeat ||
    /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
  )
    return;
  if(sessionKeys(e))return;
  if (e.code === "Space") {
    if (e.target.id === "language") return;
    e.preventDefault();
    togglePlay();
  }
  if (e.code === "KeyL") $("loop").click();
  if (e.code === "KeyM") $("metro").click();
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
    e.preventDefault();
    e.shiftKey ? recall(0, true) : recall();
  }
});
