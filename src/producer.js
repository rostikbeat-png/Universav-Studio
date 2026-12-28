const patterns = [
  /тре?п|трап|trap/i,
  /drill|др[іи]л/i,
  /phonk|фонк/i,
  /rage|рейдж/i,
  /boom.?bap|бум.?беп/i,
  /lo.?fi|ло.?ф/i,
  /pop|поп/i,
  /cinema|кіно|film/i,
  /house|хаус/i,
  /dnb|drum.?(&|and|n).?bass|днб/i,
  /techno|техно/i,
  /rock|рок/i,
  /r.?&.?b/i,
  /afro|dancehall|афро/i,
  /ambient|ембієнт/i,
];
function parseKey(q) {
  let m = q.match(
    /(?:^|\s)([a-g])([#♯b♭]?)[- ]*(minor|major|moll|dur|мінор|мажор|m)(?:$|[\s,.])/i,
  );
  return m
    ? {
        key:
          (keys.indexOf(m[1].toUpperCase()) +
            (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0) +
            12) %
          12,
        mode: /major|dur|мажор/i.test(m[3]) ? "major" : "minor",
      }
    : {};
}
function limits(x, sc = scope) {
  let z = secAt(x, bar);
  return sc === "bar"
    ? [bar * 16, bar * 16 + 16]
    : sc === "section"
      ? [z.start * 16, (z.start + z.bars) * 16]
      : [0, bars(x) * 16];
}
const savedPrints = () => projects.map((o) => o.print || fingerprint(o.x));
function transpose(x, k, m) {
  x.tracks.forEach((t) => {
    if (!t.lock && !["audio", "drum"].includes(t.inst))
      for (let n of t.notes) {
        let v = n.n + ((k - x.key + 18) % 12) - 6;
        n.n = m === x.mode ? clamp(v, 0, 127) : nearest(v, k, m);
      }
  });
  x.key = k;
  x.mode = m;
}
function describe(x, old = p) {
  let layers = x.tracks
    .slice(0, 6)
    .filter((t, i) => timbre(t) !== timbre(old.tracks[i]))
    .map((t) => t.name);
  return [
    x.before >= 72
      ? tr("⚠ Збіг ") + x.before + tr("%. Змінено схему, грув і тембри.")
      : x.mutations
        ? tr("Нещодавня схема повторилася. Обрано іншу.")
        : "",
    schemeNames[x.scheme] +
      " · " +
      grooveNames[x.groove] +
      " #" +
      x.variant +
      " · " +
      harmNames[x.harm] +
      " · " +
      formNames[x.form],
    x.bpm + " BPM · " + ton(x) + " · " + bars(x) + tr(" такт. · seed ") + x.seed,
    tr("Палітра ") +
      x.paletteSeed +
      " · " +
      x.tracks
        .slice(1, 5)
        .map((t) =>
          t.inst === "sample"
            ? soundName(bank[t.sample])
            : t.wave + " + " + t.second,
        )
        .join(", "),
    tr("Було «") +
      schemeNames[old.scheme] +
      tr("». Нові тембри — ") +
      (layers.join(", ") || tr("без змін")) +
      (x.sim != null ? tr(" · найбільший збіг ") + x.sim + "%" : ""),
  ]
    .filter(Boolean)
    .join("\n");
}
function newBeat(style, s, variation, params = {}) {
  let x = create(style, s, variation, params);
  if (variation && p && p.style === style) {
    if (x.bpm === p.bpm && !params.bpm) x.bpm += 2;
    if (x.key === p.key && params.key == null) x.key = (x.key + 5) % 12;
    if (x.scheme === p.scheme) {
      x.scheme = (x.scheme + 1) % 7;
      x.sections = sections(x.scheme, bars(x));
    }
    if (x.harm === p.harm) x.harm = (x.harm + 1) % 6;
    compose(x, x.seed);
  }
  return distinct(x, savedPrints());
}
function localPlan(q, s = seed()) {
  let x = copy(p),
    r = rand(s),
    actions = [],
    [a, b] = limits(x),
    style = patterns.findIndex((re) => re.test(q)),
    bpm = +(
      q
        .match(/(\d{2,3})\s*(bpm|уд)|bpm\s*(\d{2,3})/i)
        ?.filter((v) => /^\d+$/.test(v))[0] || 0
    ),
    key = parseKey(q);
  let length = q.match(/(\d{1,3})\s*(такт|bars|takte)/i),
    time = q.match(/(\d+):(\d\d)/),
    fresh =
      /створи|згенер|новий біт|create|generate|new beat|erstelle|neuen beat/i.test(
        q,
      );
  if (
    fresh ||
    (style >= 0 && !/прибери|додай|темніш|darker|remove|дубл/i.test(q))
  ) {
    let params = { ...key, dna: copy(p.dna) };
    if (bpm) params.bpm = num(bpm, 40, 240);
    if (style < 0) style = p.style;
    if (time || length)
      params.len = clamp(
        length
          ? +length[1]
          : Math.round(
              ((+time[1] * 60 + +time[2]) * (bpm || bpms[style])) / 240,
            ),
        8,
        160,
      );
    let y = newBeat(style, s, true, params);
    return {
      x: y,
      fresh: true,
      a: 0,
      b: bars(y) * 16,
      msg: tr("Окремий проєкт · ") + styleNames[style] + "\n" + describe(y),
    };
  }
  let inside = (n) => n.s >= a && n.s < b;
  function edit(i, label, fn) {
    let t = x.tracks[i];
    if (!t || t.lock || t.inst === "audio") return;
    let existing = t.notes.filter(inside),
      newNotes = fn(copy(existing), t);
    t.notes = t.notes
      .filter((n) => !inside(n))
      .concat(newNotes.filter(inside))
      .sort((m, n) => m.s - n.s);
    actions.push(label);
  }
  if (/темніш|darker|dunkler/i.test(q))
    for (let i of [2, 3, 4])
      edit(i, x.tracks[i].name + tr(" на октаву нижче"), (notes) =>
        notes.map((n) => ({ ...n, n: Math.max(0, n.n - 12), v: n.v * 0.91 })),
      );
  if (/піск|пісок|sand|texture|textur|перкус/i.test(q))
    edit(5, tr("Тихі шейкери в паузах"), (notes) => {
      for (let j = a + 1; j < b; j += 2)
        if (
          r() < 0.68 &&
          !x.tracks
            .slice(1, 5)
            .some((t) => t.notes.some((n) => Math.abs(n.s - j) < 0.3))
        )
          notes.push({
            s: j,
            n: r() < 0.25 ? 39 : 42,
            d: 0.55,
            v: 0.1 + r() * 0.11,
          });
      return notes;
    });
  if (/мелодія не одна|double|doppel|гармоні|harmoni/i.test(q)) {
    let core = x.tracks[3].notes.filter(inside);
    edit(4, tr("Дабли, гармонії та відповіді"), (notes) =>
      notes.concat(
        core.flatMap((n, i) => [
          {
            ...n,
            n: i % 3 === 0 ? n.n : nearest(n.n + 4, x.key, x.mode),
            v: n.v * 0.33,
          },
          ...(core[i + 1]?.s - n.s > 4
            ? [
                {
                  ...n,
                  s: n.s + 3,
                  d: 1,
                  n: nearest(n.n - 3, x.key, x.mode),
                  v: n.v * 0.36,
                },
              ]
            : []),
        ]),
      ),
    );
  }
  if (/переход|переходи|transition|überg/i.test(q))
    edit(3, tr("Мотив, розвиток і розв’язка"), (notes) => {
      let m = [0, 2, 4, 1, 3, 5, 4, 1, 0];
      let loc = uniq([
        ...x.sections
          .map((z) => (z.start + z.bars) * 16)
          .filter((e) => e > a && e <= b),
        b,
      ]);
      return notes
        .filter((n) => !loc.some((l) => n.s >= l - 12 && n.s < l))
        .concat(
          loc.flatMap((l) =>
            m.map((v, i) => ({
              s: l - 12 + i * 1.25,
              n: mid(x, v, 60),
              d: i === 8 ? 2 : 1,
              v: 0.42,
            })),
          ),
        );
    });
  if (/бас|bass/i.test(q) && !/прибери|залиш бас|keep bass/i.test(q))
    edit(1, tr("Варіювати довжину та ковзання баса"), (notes) =>
      notes.map((n, i) => ({
        ...n,
        glide: i % 3 ? 0 : pick([7, -5, 12], r),
        d: Math.max(0.25, n.d * (0.65 + r() * 0.43)),
        v: 0.63 + r() * 0.27,
      })),
    );
  if (/прибери|remove|entfern|lösche/i.test(q)) {
    let ids = /піан|piano|klavier/i.test(q)
      ? x.tracks
          .map((t, i) =>
            bank[t.sample]?.cat === "Піаніно" && t.inst === "sample" ? i : -1,
          )
          .filter((i) => i >= 0)
      : [
          /drum|барабан/i,
          /бас|bass/i,
          /акорд|chord|akkord/i,
          /мелод|melod/i,
          /пад|pad/i,
          /перкус|perc/i,
        ]
          .map((re, i) => (re.test(q) ? i : -1))
          .filter((i) => i >= 0);
    if (!ids.length)
      throw Error(tr("Такого інструмента тут немає. Інші партії залишено."));
    for (let i of ids) edit(i, tr("Прибрати ") + x.tracks[i].name, () => []);
  }
  if (/інш.*мелод|new melody|neue melodie|зміни мелод/i.test(q))
    edit(3, tr("Нова мелодична лінія"), (notes) =>
      notes.map((n) => ({ ...n, n: mid(x, Math.floor(r() * 8), 60) })),
    );
  if (scope === "all" && !p.tracks.some((t) => t.lock)) {
    if (bpm) {
      x.bpm = num(bpm, 40, 240);
      actions.push(x.bpm + " BPM");
    }
    if (key.mode) {
      transpose(x, key.key, key.mode);
      actions.push(ton(x));
    }
  }
  if (!actions.length)
    throw Error(
      tr("Не знайшов доступної партії або не розпізнав команду. Спробуйте підказку чи змініть область."),
    );
  return { x, a, b, msg: uniq(actions).join(" · ") };
}
const config = Object.freeze({on:false});
let busy = false;
function diff(y) {
  let rows = [];
  y.x.tracks.forEach((t, i) => {
    let before = y.fresh ? [] : p.tracks[i]?.notes || [],
      after = t.notes;
    let key = (n) => JSON.stringify(n),
      A = new Set(before.map(key)),
      B = new Set(after.map(key)),
      plus = after.filter((n) => !A.has(key(n))).length,
      minus = before.filter((n) => !B.has(key(n))).length;
    if (plus || minus) rows.push(t.name + " +" + plus + " / −" + minus);
  });
  return rows.join(", ");
}
async function ask(q = draft) {
  if (coProducer.mixer()) return notify(tr("Виберіть продюсера за правилами для цієї дії"));
  if (busy) return;
  if (!q.trim()) {
    notify(tr("Введіть завдання"));
    return;
  }
  draft = q;
  proposal = null;
  busy = true;
  let version = rev;
  message = "";
  drawProducer();
  try {
    const y = localPlan(q);
    if (version !== rev) throw Error(tr("Проєкт змінився, повторіть команду."));
    y.changes = diff(y);
    if (!y.changes && !y.fresh && y.x.bpm === p.bpm && ton(y.x) === ton(p))
      throw Error(tr("У цій області немає змін. Спробуйте іншу секцію."));
    proposal = { ...y, version };
  } catch (e) {
    message += " " + e.message;
  } finally {
    busy = false;
    drawProducer();
  }
}
async function approve() {
  mobileOpen = false;
  let y = proposal;
  if (!y || y.version !== rev) return;
  let report = y.msg + "\n" + y.changes;
  message = (message ? message + "\n" : "") + tr("Готово · ") + report;
  draft = "";
  proposal = null;
  if (y.fresh) {
    y.x.log.push(report);
    try{
      const result=await saveGeneratedProject(y.x,creationStamp());
      if(result.opened){message=tr("Готово · ")+report;drawProducer();}
      else notify(language==="en"?"New track saved in Projects.":"Новий трек збережено у проєктах.");
    }catch(e){message=e.message;drawProducer();fail(e);}
  } else {
    editorSelection.note = null;
    commit(report, () => {}, false, y.x);
  }
}
function dimension(k) {
  let x = copy(p),
    s = seed();
  if (k === "sounds") palette(x, s);
  else if (k === "scheme") {
    let old = x.sections;
    x.scheme = (p.scheme + 1) % 7;
    x.sections = sections(x.scheme, bars(x));
    x.tracks.forEach((t) => {
      if (t.lock || t.inst === "audio") return;
      let a = t.notes;
      t.notes = x.sections.flatMap((z) => {
        let orig =
          old.find((o) => o.id === z.id) ||
          old.find((o) => o.id === ({ d: "h", b: "i" }[z.id] || "v")) ||
          old[0];
        return range(z.bars).flatMap((j) => {
          let b = orig.start + (j % orig.bars);
          return a
            .filter((n) => Math.floor(n.s / 16) === b)
            .map((n) => ({ ...n, s: (n.s % 16) + 16 * (z.start + j) }));
        });
      });
    });
  } else {
    x.seed = s;
    x.form = (x.form + 1) % 5;
    let y = copy(x);
    compose(y, s);
    for (let i of [1, 3])
      if (!x.tracks[i].lock) x.tracks[i].notes = y.tracks[i].notes;
  }
  proposal = { x, a: 0, b: bars(x) * 16, msg: describe(x), version: rev };
  proposal.changes = diff(proposal);
  message = "";
  drawProducer();
}
function veena() {
  return (
    tr("Створи оригінальну композицію у стилі ") +
    styleNames[p.style] +
    ", " +
    p.bpm +
    " BPM, " +
    ton(p) +
    ", 4/4. " +
    bars(p) +
    tr(" тактів. ") +
    moods[p.style] +
    ".\n" +
    p.sections
      .map(
        (z) =>
          z.start +
          1 +
          "–" +
          (z.start + z.bars) +
          " " +
          sectionLabel(z) +
          " " +
          (p.lyrics[z.start] || ""),
      )
      .join("\n") +
    tr("\nГрув ") +
    grooveNames[p.groove] +
    ", swing " +
    Math.round(p.swing * 100) +
    tr("%. Гармонія ") +
    harmNames[p.harm] +
    tr(", форма ") +
    formNames[p.form] +
    ". " +
    p.dna.map((v, i) => dnaNames[i] + " " + v + "%").join(", ") +
    ".\n" +
    p.tracks
      .map(
        (t) =>
          t.name +
          " · " +
          instruments[t.inst] +
          " · " +
          t.wave +
          " · " +
          t.rack
            .filter((f) => f.on)
            .map((f) => fxnames[f.id])
            .join(", ") +
          " · " +
          (t.lock ? tr("не змінювати") : tr("окремий редагований шар")) +
          " · " +
          t.notes
            .slice(0, 8)
            .map((n) => pitch(n.n) + "@" + n.s.toFixed(1))
            .join(" "),
      )
      .join("\n") +
    tr("\nЗалиш місце під вокал. Варіюй закінчення фраз і швидкість нот. Узгодь бас із бочкою. Зроби переходи та фінальну розв’язку, запропонуй варіанти, перевір піки й баланс. Не копіюй сторонніх мелодій.\n") +
    draft
  );
}
