let rollA = 0,
  rollB = 64,
  noteH = 18,
  snap = 1,
  spanBars = 4,
  picks = new Set(),
  selectOwner = null;
function resetPick() {
  focused = null;
  picks.clear();
  selectOwner = null;
}
function selection() {
  if (current() !== selectOwner) resetPick();
  return [...picks].filter((i) => current().notes[i]);
}
function editor() {
  let t = current(),
    audio = t.inst === "audio",
    dr = t.inst === "drum";
  if (audio && pane === "notes") pane = "audio";
  if (!audio && pane === "audio") pane = "notes";
  let pages = audio
    ? { audio: ["audio", tr("Аудіо")] }
    : { notes: [dr ? "studio" : "keys", dr ? tr("Секвенсер") : tr("Піано-рол")] };
  Object.assign(pages, {
    mix: ["sliders-vertical", tr("Мікшер")],
    fx: ["mix", tr("Ефекти")],
    lyrics: ["text", tr("Текст")],
  });
  $("editor").style.setProperty("--c", colors[t.kind]);
  $("editor").innerHTML =
    `<div class="editorTop flex"><div class="tabs">${Object.entries(pages)
      .map(([k, [i, txt]]) =>
        tool(i, "pane='" + k + "';editor()", txt, pane === k ? "active" : ""),
      )
      .join("")}</div>
 <div class="grow"></div>${tool(icons[t.kind], "trackOptions()", esc(t.name), "chosen ghost", `title="${tr("Доріжка")}"`)}${ib("ellipsis", tr("Доріжка"), "trackOptions()")}${ib(panelState === "bottom" ? "minimize-2" : "maximize-2", tr("Розгорнути або згорнути редактор"), "setPanel('bottom')")}</div><div id="body" class="${pane}"></div>`;
  ({
    notes: drawRoll,
    mix: mixPanel,
    fx: fxPanel,
    audio: audioPanel,
    lyrics: lyricsPanel,
  })[pane]();
  const wave = document.querySelector(".clipWave");
  if (wave) clipBuf(t.notes[clipIndex],p).then(b=>wave.innerHTML=waveSvg(b)).catch(fail);
}
function autoScroll() {
  const notes = current().notes.filter((n) => n.s >= rollA && n.s < rollB);
  let center = notes.length
    ? avg(notes.map((n) => n.n))
    : current().kind === 1
      ? 36
      : 65;
  return (127.5 - center) * noteH - ($("roll").clientHeight - 24) / 2;
}
function drawRoll() {
  const t = current(),
    dr = t.inst === "drum",
    count = dr ? 1 : smallScreen() ? Math.min(2, spanBars) : spanBars;
  rollA = Math.floor(bar / count) * count * 16;
  rollB = Math.min(bars(p) * 16, rollA + 16 * count);
  let len = rollB - rollA;
  const picked = selection(),
    focus = t.notes[focused];
  let a = rollA / 16,
    b = rollB / 16;
  let tools = `<div class="rail noteTools">${focus ? tool("square-pen", "noteSettings()", pitch(focus.n) + (picked.length > 1 ? " × " + picked.length : ""), "noteEdit") : ""}<div class="flex pager">${ib("left", tr("Попередні такти"), "goBar(" + Math.max(0, a - count) + ")", "ghost", !a ? "disabled" : "")}<b>${a + 1 === b ? tr("Такт ") + b : tr("Такти ") + (a + 1) + "–" + b}</b>${ib("right", tr("Наступні такти"), "goBar(" + b + ")", "ghost", b === bars(p) ? "disabled" : "")}</div>
 ${dr ? "" : choose(smallScreen() ? { 1: tr("1 такт"), 2: tr("2 такти") } : { 1: tr("1 такт"), 2: tr("2 такти"), 4: tr("4 такти"), 8: tr("8 тактів") }, count, "spanBars=+this.value;drawRoll()", tr("Видимі такти"))}
 ${icon("magnet", 15)}${choose({ 0.5: "1/32", 1: "1/16", 2: "1/8", 4: "1/4" }, snap, "snap=+this.value", tr("Крок сітки"))}
 ${tool("arrows-up-from-line", "quantize()", tr("Квантувати"), "ghost qt", `title="${tr("Вибрані ноти або видимі такти")}"`)}
 <label class="flex">${tr("Свінг")} <input type="range" min="0" max=".48" step=".01" value="${p.swing}" onchange="commitNotes(tr('Свінг'),()=>p.swing=+this.value)"></label>
 <div class="grow"></div><label class="flex">${tr("Сила")}<input aria-label="${tr("Сила")}" type="number" value="${focus ? Math.round(focus.v * 127) : velocity}" min="1" max="127" onchange="setForce(this.value)"></label>
 ${dr ? "" : `<label class="flex">${tr("Довжина")}<input aria-label="${tr("Довжина")}" type="number" min=".125" step=".125" value="${+(focus?.d || duration).toFixed(3)}" onchange="setLength(this.value)"></label>`}
 ${picked.length ? ib("copy-plus", tr("Подвоїти"), 'editPick("copy")'.replaceAll('"', "'")) + ib("trash", tr("Видалити"), "editPick()") : ""}</div>`;
  if (dr) {
    $("body").innerHTML = tools + drumSteps(t);
    return;
  }
  let noteList = t.notes
    .map((n, i) => ({ ...n, i }))
    .filter((n) => n.s >= rollA && n.s < rollB);
  noteH = smallScreen()
    ? 23
    : innerHeight < 820 && panelState === "both"
      ? 15
      : 18;
  let rows = "",
    keysCol = "";
  for (let n = 127; n >= 0; n--) {
    let degree = (n - p.key + 120) % 12,
      lit = scale[p.mode].includes(degree),
      black = [1, 3, 6, 8, 10].includes(n % 12);
    rows += `<div data-pitch="${n}" class="pitchRow ${lit ? "lit" : ""} ${!degree ? "root" : ""}"></div>`;
    keysCol += btn(
      pitch(n),
      "audition(" + n + ").catch(fail)",
      "pkey " + (black ? "black " : "") + (!degree ? "tonic" : ""),
      'tabindex="-1"',
    );
  }
  let w = (s) => ((s - rollA) * 100) / len + "%";
  $("body").innerHTML =
    tools +
    `<div id="roll" data-fingerprint="${esc(p.id)}-${sel}-${rollA}-${rollB}" style="--nh:${noteH}px;--grid:${100 / len}%;--rw:${len * (smallScreen() ? 27 : 13)}px">
 <div class="rollInner">
 <div class="rollTop"><div class="keyHead">${esc(ton(p))}</div><div class="subMarks">${range(
   len / 4,
 )
   .map((j) =>
     btn(
       j % 4 ? (j % 4) + 1 : a + 1 + Math.floor(j / 4) + ".1",
       "goBar(" + (a + Math.floor(j / 4)) + ")",
       j % 4 ? "" : "strong",
     ),
   )
   .join("")}</div></div>
 <div class="rollGrid"><div class="keyCol">${keysCol}</div><div id="field" onpointerdown="rollDown(event)" oncontextmenu="event.preventDefault()">${rows}${noteList.map(({ i, s, n, d, v }) => `<div data-index="${i}" class="mnote ${picks.has(i) ? "picked" : ""}" style="top:${(127 - n) * noteH}px;left:${w(s)};width:${(100 * d) / len}%;opacity:${0.57 + 0.43 * v}" title="${pitch(n)} · ${Math.round(v * 127)}"><span>${pitch(n)}</span><i></i></div>`).join("")}<div id="needle"></div></div></div>
 <div class="vLane"><div class="keyHead">${tr("Сила")}</div><div class="vGrid" onpointerdown="rollDown(event,true)" oncontextmenu="event.preventDefault()">${noteList.map(({ i, s, v }) => `<div data-index="${i}" class="vStem ${picks.has(i) ? "picked" : ""}" style="left:${w(s)};height:${v * 88}%" title="${Math.round(v * 127)}"></div>`).join("")}</div></div></div></div>`;
  $("roll").scrollTop = autoScroll();
  transportUI();
}
function drumSteps(t) {
  const names = {
    36: tr("Бочка"),
    38: tr("Малий"),
    39: tr("Клеп"),
    42: tr("Хет"),
    46: tr("Відкр. хет"),
    49: tr("Креш"),
    45: tr("Том"),
    51: tr("Райд"),
    37: tr("Рім"),
  };
  let keys = uniq([
    36,
    38,
    42,
    46,
    39,
    45,
    49,
    ...t.notes.map((n) => n.n),
    ...Object.keys(t.map).map(Number),
  ]);
  return `<div id="drumgrid">${keys
    .map(
      (n, k) =>
        `<div class="drow" style="--pad:${colors[k % 7]}">${btn(esc(names[n] || pitch(n)), "audition(" + n + ").catch(fail)", "drumkey")}${range(
          16,
        )
          .map((s) => {
            let i = t.notes.findIndex(
                (q) => q.n === n && Math.floor(q.s) === rollA + s,
              ),
              vel = t.notes[i]?.v;
            return btn(
              "",
              `togglePad(${n},${s},${i},event.shiftKey)`,
              "pad st" +
                s +
                (i >= 0 ? " hit" : "") +
                (picks.has(i) ? " picked" : ""),
              `aria-label="${pitch(n)} · ${s + 1}" aria-pressed="${i >= 0}" style="--v:${vel?.toFixed(3) || 0}"`,
            );
          })
          .join("")}</div>`,
    )
    .join("")}</div>`;
}
function pickOnly(i) {
  resetPick();
  selectOwner = current();
  focused = i;
  picks.add(i);
}
function togglePad(n, s, i, shift) {
  if (!guard()) return;
  if (i < 0) {
    pickOnly(current().notes.length);
    noteClick(n, rollA + s, -1);
  } else if (shift) {
    pickOnly(i);
    audition(n).catch(fail);
    render();
  } else {
    pickOnly(i);
    editPick();
  }
}
function setForce(v) {
  velocity = Math.round(num(v, 1, 127));
  let a = selection();
  if (a.length && guard())
    commitNotes(tr("Сила нот"), () =>
      a.forEach((i) => (current().notes[i].v = velocity / 127)),
    );
}
function setLength(v) {
  duration = num(v, 0.125, 256);
  let a = selection();
  if (a.length && guard())
    commitNotes(tr("Тривалість"), () =>
      a.forEach((i) => {
        let n = current().notes[i];
        n.d = Math.min(duration, bars(p) * 16 - n.s);
      }),
    );
}
function quantize() {
  if (!guard()) return;
  let a = selection(),
    group = current().notes.filter((n, i) =>
      a.length ? picks.has(i) : n.s >= rollA && n.s < rollB,
    );
  if (!group.length) return notify(tr("У цих тактах немає нот"));
  commitNotes(tr("Квантизація"), () =>
    group.forEach((n) => {
      n.s = clamp(Math.round(n.s / snap) * snap, 0, bars(p) * 16 - snap);
      n.d = Math.min(n.d, bars(p) * 16 - n.s);
    }),
  );
}
function editPick(mode, ds = 0, dn = 0) {
  let a = selection(),
    t = current(),
    g = a.map((i) => t.notes[i]);
  if (!g.length || !guard()) return;
  if (mode === "copy")
    ds = Math.max(...g.map((n) => n.s + n.d)) - Math.min(...g.map((n) => n.s));
  if (
    g.some(
      (n) =>
        n.s + ds < 0 ||
        n.s + ds + n.d > bars(p) * 16 + 0.00001 ||
        n.n + dn < 0 ||
        n.n + dn > 127,
    )
  )
    return notify(tr("За межами проєкту"));
  commitNotes(
    mode === "copy"
      ? tr("Подвоєно ноти")
      : mode
        ? tr("Переміщено ноти")
        : tr("Видалено ноти"),
    () => {
      if (!mode) {
        t.notes = t.notes.filter((n, i) => !picks.has(i));
        resetPick();
        return;
      }
      if (mode === "copy") {
        resetPick();
        selectOwner = t;
        g = g.map((n) => {
          let m = copy(n);
          focused = t.notes.push(m) - 1;
          picks.add(focused);
          return m;
        });
      }
      g.forEach((n) => {
        n.s += ds;
        n.n += dn;
      });
    },
  );
}
function rollDown(e, vel = false) {
  if (!guard()) return;
  let host = e.currentTarget,
    el = e.target.closest("[data-index]"),
    r = host.getBoundingClientRect(),
    stride = r.width / (rollB - rollA),
    t = current();
  if (!el) {
    if (vel || !e.target.dataset.pitch || e.button !== 0) return;
    let s = clamp(
        Math.floor((e.clientX - r.left) / stride / snap) * snap + rollA,
        rollA,
        rollB - snap,
      ),
      n = +e.target.dataset.pitch;
    host.setPointerCapture(e.pointerId);
    host.onpointerup = (a) => {
      host.onpointerup = null;
      if (Math.hypot(a.clientX - e.clientX, a.clientY - e.clientY) < 6) {
        pickOnly(t.notes.length);
        noteClick(n, s, -1);
      }
    };
    host.onpointercancel = () => (host.onpointerup = null);
    return;
  }
  host.onpointerup = null;
  e.preventDefault();
  let i = +el.dataset.index;
  if (e.shiftKey && picks.has(i)) {
    picks.delete(i);
    focused = [...picks].at(-1) ?? null;
    render();
    return;
  }
  if (!picks.has(i) && !e.shiftKey) resetPick();
  selectOwner = t;
  picks.add(i);
  focused = i;
  if (e.button === 2) {
    editPick();
    return;
  }
  let resize = e.target.tagName === "I",
    items = selection().map((j) => [j, t.notes[j]]),
    delta = null;
  host.setPointerCapture(e.pointerId);
  host.onpointermove = (a) => {
    if (Math.hypot(a.clientX - e.clientX, a.clientY - e.clientY) < 3 && !delta)
      return;
    let ds = Math.round((a.clientX - e.clientX) / stride / snap) * snap,
      dn = -Math.round((a.clientY - e.clientY) / noteH),
      v = clamp((r.bottom - a.clientY) / r.height / 0.88, 1 / 127, 1);
    delta = items.map(([j, n]) => {
      let obj = vel
        ? { v }
        : resize
          ? { d: clamp(n.d + ds, 0.125, bars(p) * 16 - n.s) }
          : {
              s: clamp(n.s + ds, 0, bars(p) * 16 - n.d),
              n: clamp(n.n + dn, 0, 127),
            };
      let m = host.querySelector('[data-index="' + j + '"]');
      if (m) {
        if (vel) m.style.height = v * 88 + "%";
        else if (resize) m.style.width = stride * obj.d + "px";
        else
          m.style.transform = `translate(${(obj.s - n.s) * stride}px,${(n.n - obj.n) * noteH}px)`;
      }
      return [n, obj];
    });
  };
  host.onpointerup = () => {
    host.onpointermove = host.onpointerup = null;
    if (delta)
      commitNotes(
        vel ? tr("Сила нот") : resize ? tr("Тривалість") : tr("Переміщення"),
        () => delta.forEach(([n, obj]) => Object.assign(n, obj)),
      );
    else {
      if (!e.shiftKey) pickOnly(i);
      render();
    }
    if (!playing && !vel) audition(t.notes[i].n).catch(fail);
  };
  host.onpointercancel = () => render();
}
document.addEventListener("keydown", (e) => {
  if (!p || !editorSession || tab === "projects" || $("modal").open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))
    return;
  let ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === "KeyS") {
    e.preventDefault();
    download(p.name + ".json", projectFile(p), "application/json");
  }
  if (e.key === "Escape") {
    if (mobileOpen) producerToggle();
    else if (panelState !== "both") setPanel(panelState);
  }
  if (tab !== "studio" || pane !== "notes" || !selection().length) return;
  let moves = {
    ArrowLeft: [-snap, 0],
    ArrowRight: [snap, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  if (e.key in moves) {
    e.preventDefault();
    editPick("move", ...moves[e.key]);
  } else if (ctrl && e.code === "KeyD") {
    e.preventDefault();
    editPick("copy");
  } else if (["Delete", "Backspace"].includes(e.key)) {
    e.preventDefault();
    editPick();
  }
});

function noteSettings() {
  let n = current().notes[focused];
  if (!n || !guard()) return;
  modal(
    tr("Нота · ") + pitch(n),
    `<div class="row"><label class="v">${tr("Висота")} ${choose(Object.fromEntries(range(128).map((k) => [k, pitch(k)])), n.n, "void 0", tr("Висота")).replace("<select", '<select id="pp"')}</label>
 ${[
   [tr("Початок"), "ps", n.s, 0, bars(p) * 16 - 0.125],
   [tr("Тривалість"), "pd", n.d, 0.125, 256],
   [tr("Сила"), "pv", Math.round(n.v * 127), 1, 127],
 ]
   .map(
     ([l, id, v, min, max]) =>
       `<label class="v">${l}<input id="${id}" type="number" step="any" min="${min}" max="${max}" value="${+v.toFixed(3)}"></label>`,
   )
   .join("")}</div>
 <small>${tr("Час від початку проєкту в кроках по 1/16. У такті 16 кроків.")}</small>
 <div class="row">${btn(tr("Застосувати"), "applyNote()", "primary")}${btn(tr("Подвоїти"), "$('modal').close();editPick('copy')")}${btn(tr("Видалити"), "$('modal').close();editPick()", "danger")}</div>`,
  );
}
function applyNote() {
  let n = current().notes[focused];
  if (!n || !guard()) return;
  let s = num($("ps").value, 0, bars(p) * 16 - 0.125, n.s),
    d = num($("pd").value, 0.125, bars(p) * 16 - s, n.d);
  let vals = {
    s,
    d,
    n: +$("pp").value,
    v: num($("pv").value, 1, 127, 90) / 127,
  };
  $("modal").close();
  commitNotes(tr("Параметри ноти"), () => {
    Object.assign(n, vals);
    bar = Math.floor(s / 16);
    cursor = bar * 16;
    scrollToBar = true;
  });
  if ($("roll")) {
    $("roll").scrollTop = (127 - n.n) * noteH - $("roll").clientHeight / 2;
    $("roll").scrollLeft =
      ((s - rollA) / (rollB - rollA)) * $("field").clientWidth -
      $("roll").clientWidth / 2;
  }
}

// The scheduler reads the same MIDI arrays on its next lookahead interval.
function commitNotes(label, fn) {
  const running =
    playing &&
    live?.x === p &&
    live.cycle !== null &&
    rec?.state !== "recording";
  commit(label, fn, running);
  if (running) {
    for (const id of idsOf(current()))
      if (!cache[id])
        decode(id)
          .then((b) => (cache[id] = b))
          .catch(fail);
    render();
  }
}
