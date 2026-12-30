function limits(x, sc = scope) {
  let z = secAt(x, bar);
  return sc === "bar"
    ? [bar * 16, bar * 16 + 16]
    : sc === "section"
      ? [z.start * 16, (z.start + z.bars) * 16]
      : [0, bars(x) * 16];
}
const savedPrints = () => projects.map((o) => o.print || fingerprint(o.x));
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
    [a, b] = limits(x),
    { fresh, style, bpm, key, length, seconds } = parseRequest(q);
  if (fresh) {
    let params = { ...key, dna: copy(p.dna) };
    if (bpm) params.bpm = num(bpm, 40, 240);
    if (style < 0) style = p.style;
    if (seconds != null || length != null)
      params.len = clamp(
        length ?? Math.round((seconds * (bpm || bpms[style])) / 240),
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
  const actions = ruleEdits(x, q, [a, b], r, {
    tr,
    isPiano: (t) => bank[t.sample]?.cat === "Піаніно",
  });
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
const diff = (y) => noteChanges(y.fresh ? [] : p.tracks, y.x.tracks);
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
  let version = documentStore.revision;
  message = "";
  drawProducer();
  try {
    const y = localPlan(q);
    if (version !== documentStore.revision) throw Error(tr("Проєкт змінився, повторіть команду."));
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
// The producer with built-in rules: what its panel shows.
function localProducerView() {
  const y = proposal, s = secAt(p, bar);
  return {
    hosted, busy, message, warning:message.includes(tr("Перехід")), undo:!!editHistory.past.length,
    plan:y && {
      fresh:!!y.fresh, again:!!y.fresh && !config.on, text:y.msg, changes:y.changes,
      title:tr("План ·") + " " + (y.fresh ? tr("новий проєкт") : tr("такти ") + (1 + y.a / 16) + "–" + y.b / 16),
    },
    seed:p.seed, dna:p.dna.map((value, i) => ({name:dnaNames[i], value})), about:describe(p), credits:credits(y?.x || p),
    draft, scope, scopes:[
      ["all", tr("Увесь проєкт")],
      ["section", sectionLabel(s) + " · " + (s.start + 1) + "–" + (s.start + s.bars)],
      ["bar", tr("Такт ") + (bar + 1)],
    ],
  };
}
async function approve() {
  mobileOpen = false;
  let y = proposal;
  if (!y || y.version !== documentStore.revision) return;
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
    followSections(x, old);
  } else {
    x.seed = s;
    x.form = (x.form + 1) % 5;
    let y = copy(x);
    compose(y, s);
    for (let i of [1, 3])
      if (!x.tracks[i].lock) x.tracks[i].notes = y.tracks[i].notes;
  }
  proposal = { x, a: 0, b: bars(x) * 16, msg: describe(x), version: documentStore.revision };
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
