let velocity = 90,
  duration = 2,
  masterEdit = false;
const current = () => p.tracks[sel],
  guard = () => {
    if (current().lock) {
      notify(tr("Спершу зніміть замок доріжки"));
      return false;
    }
    return true;
  };
function addTrack() {
  modal(
    tr("Нова доріжка"),
    choose(instruments, "synth", "void 0", tr("Тип")).replace(
      "<select",
      '<select id="instrument"',
    ) +
      `<input id="trackName" placeholder="${tr("Назва")}">` +
      btn(
        tr("Створити"),
        "newTrack($('instrument').value,$('trackName').value)",
        "primary",
      ),
  );
}
function newTrack(i, name) {
  if (p.tracks.length >= 80) return notify(tr("Досягнуто 80 доріжок"));
  tab = "studio";
  resetPick();
  masterEdit = false;
  clipIndex = 0;
  $("modal").close();
  commit(tr("Додано доріжку"), () => {
    let t = track(
      i === "audio" ? 7 : i === "drum" ? 0 : 3,
      name || instruments[i],
      i,
    );
    if (i === "drum") {
      t.map = kit(3);
      t.mix = 0.6;
    }
    if (i === "sample") t.sample = pool("Піаніно")[0].id;
    sel = p.tracks.push(t) - 1;
    pane = i === "audio" ? "audio" : "notes";
    focused = null;
  });
  $("arr").scrollTop = $("arr").scrollHeight;
}
function editSections() {
  modal(
    tr("Структура композиції"),
    `<small>${tr("Розмір секцій зберігається. Перестановка переміщує ноти та аудіо за їхнім початком.")}</small>` +
      p.sections
        .map(
          (z, i) =>
            '<div class="row"><small>' +
            (z.start + 1) +
            "–" +
            (z.start + z.bars) +
            "</small>" +
            `<input maxlength="50" style="width:12em" placeholder="${tr('Назва')}" value="${esc(z.title||'')}" onchange="commit(tr('Секція'),()=>p.sections[${i}].title=this.value.trim())">`+
            choose(
              {plain:tr("Аранжування"),...sectionNames},
              z.plain ? "plain" : z.id,
              `commit(tr('Секція'),()=>Object.assign(p.sections[${i}],{plain:this.value==='plain',id:this.value==='plain'?'v':this.value}))`,
            ) +
            (i ? btn("↑", "moveSection(" + i + ")") : "") +
            btn(tr("Повторити секцію"), "repeatSection(" + i + ")") +
            "</div>",
        )
        .join("") +
      btn(
        tr("+ 4 порожні такти"),
        "if(bars(p)<509){commit(tr('Нова секція'),()=>p.sections.push({id:'v',start:bars(p),bars:4}));editSections()}",
      ),
  );
}
function structureOk() {
  if (p.tracks.some((t) => t.lock)) {
    $("err").textContent = tr("Спочатку розблокуйте доріжки");
    return false;
  }
  return true;
}
function moveSection(i) {
  if (!structureOk()) return;
  commit(tr("Переміщення секції"), () => {
    let a = p.sections[i - 1],
      b = p.sections[i],
      move = (s) =>
        s < a.start || s >= b.start + b.bars
          ? s
          : s < b.start
            ? s + b.bars
            : s - a.bars;
    p.tracks.forEach((t) => {
      if (t.regions) t.regions = t.regions.map(r=>({...r,start:move(r.start)}));
      for (let n of new Set([...t.notes, ...t.takes]))
        n.s = move(n.s / 16) * 16;
      t.auto = Object.fromEntries(
        Object.entries(t.auto).map(([k, v]) => [move(+k), v]),
      );
    });
    p.lyrics = Object.fromEntries(
      Object.entries(p.lyrics).map(([k, v]) => [move(+k), v]),
    );
    b.start = a.start;
    a.start += b.bars;
    p.sections.splice(i - 1, 2, b, a);
  });
  editSections();
}
function repeatSection(i) {
  let z = p.sections[i],
    len = bars(p);
  if (!structureOk() || len + z.bars > 512) return;
  commit(tr("Копія секції в кінці"), () => {
    for (let t of p.tracks) {
      if (t.regions) t.regions.push(...t.regions.filter(r=>r.start>=z.start && r.start<z.start+z.bars)
        .map(r=>({...r,start:r.start+len-z.start})));
      t.notes.push(
        ...t.notes
          .filter((n) => n.s >= z.start * 16 && n.s < (z.start + z.bars) * 16)
          .map((n) => ({ ...n, s: n.s + (len - z.start) * 16 })),
      );
    }
    p.sections.push({ ...z, start: len });
    p.lyrics[len] = p.lyrics[z.start] || "";
  });
  editSections();
}
async function audition(n) {
  let c = context(),
    t = current();
  for (let id of [t.map[n], t.sample].filter(Boolean))
    cache[id] = await decode(id);
  voice(
    c,
    t,
    { n, d: 3, v: 0.62, s: 0 },
    c.currentTime + 0.01,
    c.destination,
    unit(p),
    p,
    [],
  );
}
function noteClick(n, s, i = -1) {
  if (!guard()) return;
  if (i >= 0) {
    pickOnly(i);
    render();
    return;
  }
  pickOnly(current().notes.length);
  commitNotes(tr("Додано ") + pitch(n), () =>
    current().notes.push({
      s,
      n,
      d: current().inst === "drum" ? 1 : Math.min(duration, bars(p) * 16 - s),
      v: velocity / 127,
    }),
  );
  if (!playing) audition(n).catch(fail);
}
function adjust(i, k, v) {
  let t = i < 0 ? p.master : p.tracks[i];
  if (t.lock) {
    notify(tr("Доріжку заблоковано"));
    render();
    return;
  }
  commit(t.name || tr("Майстер"), () => (t[k] = v), true);
  if (["vol","pan"].includes(k) && $(k+i)) { $(k+i).value = v; $(k+i).title = k === "vol" ? tr("Гучність")+" · "+dbText(v) : tr("Панорама")+" · "+Math.round(v*100)+"%"; }
  refreshGain();
  if (i < 0 && live?.x === p) live.bus.master.vol.gain.value = v;
}
const channel = () => (masterEdit ? p.master : current());
function fxChange(fn) {
  if (!masterEdit && !guard()) return;
  let run = playing;
  commit(tr("Ланцюг ефектів"), () => fn(channel()));
  if (run) resumeRange();
}
function fxMove(i, k) {
  fxChange((t) => {
    let [a] = t.rack.splice(i, 1);
    if (k) t.rack.splice(i + k, 0, a);
  });
}
function fxPreset(k) {
  fxChange((t) => {
    t.rack = [
      [fx("eq", 2), fx("comp", 0.44), fx("verb", 0.16)],
      [fx("eq", -4), fx("crush", 0.6), fx("chorus", 0.3), fx("drive", 0.14)],
      [fx("phaser", 0.4), fx("delay", 0.28), fx("verb", 0.5)],
    ][k];
    if (masterEdit) t.rack.push(fx("limit", 0.92));
  });
}
function fxPanel() {
  let t = channel(),
    z = secAt(p, bar);
  $("body").innerHTML =
    `<div class="v padded"><div class="row">${btn(esc(current().name), "masterEdit=false;editor()", !masterEdit ? "on" : "")}${btn(tr("Майстер"), "masterEdit=true;editor()", masterEdit ? "on" : "")}${[tr("Чистий"), tr("Касета"), tr("Космос")].map((k, i) => btn(k, "fxPreset(" + i + ")", "ghost")).join("")}</div>
 ${
   masterEdit
     ? ""
     : `<div class="row">${t.inst !== "audio" ? choose(t.kind === 0 || t.kind === 5 ? { drum: instruments.drum } : { synth: instruments.synth, fm: instruments.fm, sample: instruments.sample }, t.inst, "fxChange(t=>{t.inst=this.value;if(t.inst==='sample')t.sample??=pool('Піаніно')[0].id})") : ""}
 ${t.inst === "drum" ? kitNames.map((k, i) => btn(k, "fxChange(t=>{t.map=kit(" + i + ");t.mix=[.24,.34,.65,.94,.67,.32][" + i + "];p.kit=" + i + "})", "ghost")).join("") : ["synth", "fm"].includes(t.inst) ? ["wave", "second"].map((k) => choose(Object.fromEntries(waveforms.map((w) => [w, w])), t[k], "fxChange(t=>t." + k + "=this.value)")).join("") : t.inst === "sample" ? esc(soundName(bank[t.sample])) + btn(tr("Замінити"), "navTo('library')") : ""}
 ${btn(tr("Назва"), "if(guard()){let name=prompt(tr('Назва'),current().name);if(name)commit(tr('Назва доріжки'),()=>current().name=name.slice(0,60))}")}</div>
 <div class="grid">${[
   [tr("Фільтр"), "cut", 100, 20000, 10],
   [tr("Сайдчейн від бочки"), "duck", 0, 1, 0.01],
   ...(["synth", "fm"].includes(t.inst)
     ? [
         [tr("Атака"), "attack", 0.001, 1, 0.001],
         [tr("Згасання"), "release", 0.02, 3, 0.01],
         [tr("Розлад"), "detune", 0, 35, 1],
       ]
     : []),
 ]
   .map(([l, k, a, b, s]) =>
     slider(l, t[k], a, b, s, "fxChange(t=>t." + k + "=+this.value)"),
   )
   .join(
     "",
   )}${slider(tr("Гучність · ") + sectionLabel(z), t.auto[z.start] ?? 1, 0, 1.5, 0.01, "fxChange(t=>t.auto[" + z.start + "]=+this.value)")}</div>`
 }
 <div class="grid">${t.rack.map((e, i) => '<div class="card v"><div class="row">' + btn(fxnames[e.id], "fxChange(t=>t.rack[" + i + "].on=!t.rack[" + i + "].on)", e.on ? "on" : "", `title="${tr("Увімкнути / обійти")}"`) + (i ? btn("↑", "fxMove(" + i + ",-1)", "tiny") : "") + (i < t.rack.length - 1 ? btn("↓", "fxMove(" + i + ",1)", "tiny") : "") + btn("×", "fxMove(" + i + ",0)", "tiny") + "</div>" + (e.id==="eq8"?eqPanel(e,i):slider(e.id === "eq" ? tr("дБ") : tr("Сила"), e.v, e.id === "eq" ? -12 : e.id === "limit" ? 0.5 : 0, e.id === "eq" ? 12 : 1, 0.01, "fxChange(t=>t.rack[" + i + "].v=+this.value)")) + "</div>").join("")}</div>
 <div class="row">${masterEdit?"":btn("VST3","vstPanel(sel)")}${choose(fxnames, "eq", "void 0").replace("<select", '<select id="addFx"')}${btn(tr("+ Ефект"), "fxChange(t=>{let k=$('addFx').value;t.rack.push(fx(k,k==='limit'?.92:k==='eq'?2:.28))})")}</div></div>`;
}
function lyricsPanel() {
  let z = secAt(p, bar);
  $("body").innerHTML =
    '<div class="v padded">' +
    choose(
      p.sections.map((s) => sectionLabel(s) + " · " + (s.start + 1)),
      p.sections.indexOf(z),
      "goBar(p.sections[this.value].start)",
    ) +
    `<textarea id="words" placeholder="${tr("Текст секції…")}" onchange="commit(tr('Текст'),()=>p.lyrics[` +
    z.start +
    ']=this.value,true)">' +
    esc(p.lyrics[z.start]) +
    "</textarea>" +
    btn(tr("Додати ідею хука"), "hookIdea()") +
    "</div>";
}
function hookIdea() {
  let r = rand(seed()),
    a = pick(
      p.dna[0] > 50
        ? [tr("Місто спить"), tr("Сліди на склі"), tr("Темна вода"), tr("Згасли вікна")]
        : [tr("Лови цей ритм"), tr("Сонце в долонях"), tr("Крок за кроком")],
      r,
    ),
    b = pick(
      [tr("ми ще тут"), tr("я не зупинюсь"), tr("час іде по колу"), tr("залиш мені звук")],
      r,
    ),
    z = secAt(p, bar);
  commit(
    tr("Ідея хука"),
    () =>
      (p.lyrics[z.start] = (
        (p.lyrics[z.start] || "") +
        "\n" +
        a +
        ", " +
        b +
        "\n" +
        (p.bpm > 125 ? a + " — " + a.toLowerCase() : b + ", " + b)
      ).trim()),
  );
}
let slices = [],
  sliceOrder = [],
  sliceId = "";
function audioPanel() {
  let t = current(),
    n = t.notes[clipIndex],
    e = bank[n?.src];
  $("body").innerHTML =
    '<div class="padded row">' +
    btn(tr("Імпорт аудіо"), "$('files').click()") +
    btn(
      rec?.state === "recording" ? tr("Завершити запис") : tr("Записати дубль"),
      "record().catch(fail)",
      "record",
    ) +
    btn(tr("Бібліотека"), "navTo('library')") +
    (latency
      ? `<small>${tr("Оцінка браузера ≈")} ` + latency.toFixed(1) + ` ${tr("мс")}</small>`
      : "") +
    '</div><div id="clips" class="v padded"></div>';
  if (!e) {
    $("clips").innerHTML =
      tr("Виберіть аудіокліп на таймлайні або додайте звук із бібліотеки.");
    return;
  }
  $("clips").innerHTML =
    choose(
      t.notes.map(
        (a) => soundName(bank[a.src]) + tr(" · такт ") + (1 + Math.floor(a.s / 16)),
      ),
      clipIndex,
      "focusTrack(sel,Math.floor(current().notes[+this.value].s/16),+this.value)",
    ) +
    `<div class="clipWave"></div><div class="row">${btn(txt("Аудіошари","Audio layers"),"layerMenu()","primary")}${btn(tr("Прослухати"), "clipBuf(current().notes[clipIndex],p).then(preview).catch(fail)")}${btn(tr("Реверс"), "clipEdit('rev',!current().notes[clipIndex].rev)", n.rev ? "on" : "")}${btn(tr("До темпу й ладу"), "syncClip()")}${btn(tr("Прибрати кліп"), 'if(guard())commit(tr("Кліп"),()=>{current().notes.splice(clipIndex,1);clipIndex=0})'.replaceAll('"', "'"))}</div>
 <div class="grid">${slider("Fade in · s",num(n.fadeIn,0,30,.003),0,30,.001,"clipEdit('fadeIn',+this.value)")}${slider("Fade out · s",num(n.fadeOut,0,30,.006),0,30,.001,"clipEdit('fadeOut',+this.value)")}</div>
 <div class="grid">${slider(tr("Висота · півтони"), n.shift || 0, -12, 12, 1, "clipEdit('shift',+this.value)")}<label>${tr("Старт у кроках")} <input type="number" min="0" step=".01" value="${n.s.toFixed(2)}" onchange="clipEdit('s',num(this.value,0,bars(p)*16-1))"></label><label>${tr("Довжина")} <input type="number" min=".1" step=".25" value="${n.d.toFixed(2)}" onchange="clipEdit('d',num(this.value,.1,1024))"> ${tr("кроків")}</label></div>
 <div class="row">${t.takes.map((a, i) => btn(tr("Дубль ") + (i + 1), "if(guard())commit(tr('Вибір дубля'),()=>current().notes[clipIndex]=copy(current().takes[" + i + "]))")).join("")}</div>
 <div class="row">${btn(tr("Наспів → MIDI"), "vocalTool(false).catch(fail)")}${btn(tr("Корекція у лад"), "vocalTool(true).catch(fail)")}<small>${tr("Експериментально · один голос без акомпанементу, до 150 с. Результат на новій доріжці.")}</small></div>
 <details><summary>${tr("Слайсер")}</summary><div class="v"><div class="row">${btn(tr("За атаками"), "sliceAudio(0).catch(fail)")}${btn(tr("8 частин"), "sliceAudio(8).catch(fail)")}</div><div id="pads" class="row"></div></div></details>`;
}
function clipEdit(k, v) {
  if (guard())
    commit(tr("Аудіокліп"), () => {
      let n = current().notes[clipIndex];
      n[k] = v;
      if (k === "d") n.sync = true;
    });
}
function syncClip() {
  if (!guard()) return;
  let n = current().notes[clipIndex],
    e = bank[n.src],
    len = e.bpm ? 16 : +prompt(tr("На скільки тактів розтягнути?"), 1) * 16;
  if (!len) return;
  commit(tr("Синхронізація"), () => {
    n.sync = true;
    n.d = num(len, 0.25, 1024);
    if (e.n != null) n.shift = ((p.key - (e.n % 12) + 18) % 12) - 6;
  });
}
async function sliceAudio(count) {
  sliceId = current().notes[clipIndex].src;
  let b = await decode(sliceId),
    a = b.getChannelData(0);
  slices = [0];
  if (count)
    for (let i = 1; i < count; i++) slices.push((i * b.duration) / count);
  else {
    let last = 0.005;
    for (let i = 0; i < a.length && slices.length < 32; i += 512) {
      let m = 0;
      for (let j = i; j < Math.min(i + 512, a.length); j++)
        m += Math.abs(a[j]) / 512;
      if (
        m > 0.015 &&
        m > last * 2.15 &&
        i / b.sampleRate - slices.at(-1) > 0.105
      )
        slices.push(i / b.sampleRate);
      last = 0.66 * last + 0.34 * m;
    }
  }
  slices.push(b.duration);
  sliceOrder = [];
  pads();
}
function pads() {
  $("pads").innerHTML =
    range(slices.length - 1)
      .map((i) => btn(tr("Пед ") + (i + 1), "hitPad(" + i + ")"))
      .join("") +
    `<label>${tr("Мітка, с")} <input type="number" step=".01" id="marker"></label>` +
    btn(
      tr("Розрізати"),
      "let n=+$('marker').value;if(n>0&&n<slices.at(-1)){slices=uniq([...slices,n]).sort((a,b)=>a-b);sliceOrder=[];pads()}",
    ) +
    btn(tr("Очистити чергу"), "sliceOrder=[];pads()") +
    "<span>" +
    sliceOrder.map((n) => n + 1).join(" → ") +
    "</span>" +
    (sliceOrder.length
      ? btn(tr("Зібрати на новій доріжці"), "arrangeSlices()")
      : "");
}
async function hitPad(i) {
  sliceOrder.push(i);
  pads();
  preview(
    await clipBuf({ src: sliceId, from: slices[i], to: slices[i + 1] }, p),
  );
}
function arrangeSlices() {
  commit(tr("Нарізка"), () => {
    let t = track(7, tr("Нарізка"), "audio"),
      s = bar * 16;
    for (let i of sliceOrder) {
      let d = (slices[i + 1] - slices[i]) / unit(p);
      t.notes.push({
        n: 60,
        v: 0.9,
        s,
        d,
        src: sliceId,
        from: slices[i],
        to: slices[i + 1],
      });
      s += d;
    }
    if (s > 8192) throw Error(tr("Задовга черга"));
    p.sections.at(-1).bars += Math.max(0, Math.ceil(s / 16) - bars(p));
    sel = p.tracks.push(t) - 1;
    clipIndex = 0;
  });
}
let clipboardNotes;
function clipTools() {
  const z = secAt(p, bar),
    t = current();
  modal(
    tr("Фрагмент · ") + t.name,
    `<div class="row">${choose({ bar: tr("Такт ") + (bar + 1), section: sectionLabel(z) + " · " + (z.start + 1) + "–" + (z.start + z.bars) }, scope === "bar" ? "bar" : "section", "void 0").replace("<select", '<select id="clipRange"')}</div>
 <p>${tr("Операції діють на вибраній доріжці за початком нот і кліпів. Вставлення замінює матеріал від поточного такту.")}</p>
 <div class="row">${btn(tr("Слухати разом"), "let [a,b]=limits(p,$('clipRange').value);$('modal').close();previewPart(p,a,b)")}${btn(tr("Копіювати"), "copyFragment(false)")}${btn(tr("Вирізати"), "copyFragment(true)")}${clipboardNotes ? btn(tr("Вставити · ") + clipboardNotes.name.replace(/[&<>"']/g, "") + " · " + clipboardNotes.d / 16 + tr(" т."), "pasteFragment()", "primary") : ""}</div>`,
  );
}
function copyFragment(cut) {
  if (cut && !guard()) return;
  let [a, b] = limits(p, $("clipRange").value),
    t = current(),
    inside = (n) => n.s >= a && n.s < b;
  let notes = t.notes.filter(inside).map((n) => ({ ...n, s: n.s - a }));
  if (!notes.length) {
    $("err").textContent = tr("У цьому фрагменті немає нот або кліпів");
    return;
  }
  clipboardNotes = { notes, name: t.name, d: b - a, audio: t.inst === "audio" };
  if (cut)
    commit(tr("Вирізати фрагмент"), () => {
      t.notes = t.notes.filter((n) => !inside(n));
      focused = null;
    });
  $("modal").close();
  notify(tr("У буфері · ") + notes.length);
}
function pasteFragment() {
  if (!guard()) return;
  let t = current(),
    a = bar * 16,
    k = clipboardNotes;
  if (k.audio !== (t.inst === "audio") || a + k.d > bars(p) * 16) {
    $("err").textContent = tr("Потрібні сумісна доріжка та достатньо тактів");
    return;
  }
  commit(tr("Вставити фрагмент"), () => {
    t.notes = t.notes
      .filter((n) => n.s < a || n.s >= a + k.d)
      .concat(k.notes.map((n) => ({ ...n, s: a + n.s })));
    focused = null;
    clipIndex = 0;
  });
  $("modal").close();
}
