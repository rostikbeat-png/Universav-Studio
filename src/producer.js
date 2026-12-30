import { coProducer } from './coproducer.js';
import { drawProducer } from './desktop.js';
import { language, tr } from './i18n.js';
import { commit, creationStamp, saveGeneratedProject } from './io.js';
import { bank, bpms, clamp, compose, copy, create, credits, distinct, dnaNames, fingerprint,
  formNames, fxnames, grooveNames, harmNames, instruments, moods, num, palette, schemeNames,
  sectionLabel, seed, soundName, styleNames, ton, uniq } from './music.js';
import { bars, followSections, noteChanges, parseRequest, pitch, rand, ruleEdits, secAt, sections,
  timbre, transpose } from './offline-core.ts';
import { documentStore, editHistory, editorNavigation, editorSelection, hosted, sessionState,
  viewport } from './state.js';
import { fail, notify } from './ui.js';

function limits(x, sc = editorNavigation.scope) {
  let z = secAt(x, editorNavigation.bar);
  return sc === "bar"
    ? [editorNavigation.bar * 16, editorNavigation.bar * 16 + 16]
    : sc === "section"
      ? [z.start * 16, (z.start + z.bars) * 16]
      : [0, bars(x) * 16];
}
const savedPrints = () => sessionState.projects.map((o) => o.print || fingerprint(o.x));
function describe(x, old = documentStore.project) {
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
  if (variation && documentStore.project && documentStore.project.style === style) {
    if (x.bpm === documentStore.project.bpm && !params.bpm) x.bpm += 2;
    if (x.key === documentStore.project.key && params.key == null) x.key = (x.key + 5) % 12;
    if (x.scheme === documentStore.project.scheme) {
      x.scheme = (x.scheme + 1) % 7;
      x.sections = sections(x.scheme, bars(x));
    }
    if (x.harm === documentStore.project.harm) x.harm = (x.harm + 1) % 6;
    compose(x, x.seed);
  }
  return distinct(x, savedPrints());
}
function localPlan(q, s = seed()) {
  let x = copy(documentStore.project),
    r = rand(s),
    [a, b] = limits(x),
    { fresh, style, bpm, key, length, seconds } = parseRequest(q);
  if (fresh) {
    let params = { ...key, dna: copy(documentStore.project.dna) };
    if (bpm) params.bpm = num(bpm, 40, 240);
    if (style < 0) style = documentStore.project.style;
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
  if (editorNavigation.scope === "all" && !documentStore.project.tracks.some((t) => t.lock)) {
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
const diff = (y) => noteChanges(y.fresh ? [] : documentStore.project.tracks, y.x.tracks);
async function ask(q = sessionState.draft) {
  if (coProducer.mixer()) return notify(tr("Виберіть продюсера за правилами для цієї дії"));
  if (busy) return;
  if (!q.trim()) {
    notify(tr("Введіть завдання"));
    return;
  }
  sessionState.draft = q;
  sessionState.proposal = null;
  busy = true;
  let version = documentStore.revision;
  sessionState.message = "";
  drawProducer();
  try {
    const y = localPlan(q);
    if (version !== documentStore.revision) throw Error(tr("Проєкт змінився, повторіть команду."));
    y.changes = diff(y);
    if (!y.changes && !y.fresh && y.x.bpm === documentStore.project.bpm && ton(y.x) === ton(documentStore.project))
      throw Error(tr("У цій області немає змін. Спробуйте іншу секцію."));
    sessionState.proposal = { ...y, version };
  } catch (e) {
    sessionState.message += " " + e.message;
  } finally {
    busy = false;
    drawProducer();
  }
}
// The producer with built-in rules: what its panel shows.
function localProducerView() {
  const y = sessionState.proposal, s = secAt(documentStore.project, editorNavigation.bar);
  return {
    hosted, busy, message: sessionState.message, warning:sessionState.message.includes(tr("Перехід")), undo:!!editHistory.past.length,
    plan:y && {
      fresh:!!y.fresh, again:!!y.fresh && !config.on, text:y.msg, changes:y.changes,
      title:tr("План ·") + " " + (y.fresh ? tr("новий проєкт") : tr("такти ") + (1 + y.a / 16) + "–" + y.b / 16),
    },
    seed:documentStore.project.seed, dna:documentStore.project.dna.map((value, i) => ({name:dnaNames[i], value})), about:describe(documentStore.project), credits:credits(y?.x || documentStore.project),
    draft: sessionState.draft, scope: editorNavigation.scope, scopes:[
      ["all", tr("Увесь проєкт")],
      ["section", sectionLabel(s) + " · " + (s.start + 1) + "–" + (s.start + s.bars)],
      ["bar", tr("Такт ") + (editorNavigation.bar + 1)],
    ],
  };
}
async function approve() {
  viewport.mobileOpen = false;
  let y = sessionState.proposal;
  if (!y || y.version !== documentStore.revision) return;
  let report = y.msg + "\n" + y.changes;
  sessionState.message = (sessionState.message ? sessionState.message + "\n" : "") + tr("Готово · ") + report;
  sessionState.draft = "";
  sessionState.proposal = null;
  if (y.fresh) {
    y.x.log.push(report);
    try{
      const result=await saveGeneratedProject(y.x,creationStamp());
      if(result.opened){sessionState.message=tr("Готово · ")+report;drawProducer();}
      else notify(language==="en"?"New track saved in Projects.":"Новий трек збережено у проєктах.");
    }catch(e){sessionState.message=e.message;drawProducer();fail(e);}
  } else {
    editorSelection.note = null;
    commit(report, () => {}, false, y.x);
  }
}
function dimension(k) {
  let x = copy(documentStore.project),
    s = seed();
  if (k === "sounds") palette(x, s);
  else if (k === "scheme") {
    let old = x.sections;
    x.scheme = (documentStore.project.scheme + 1) % 7;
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
  sessionState.proposal = { x, a: 0, b: bars(x) * 16, msg: describe(x), version: documentStore.revision };
  sessionState.proposal.changes = diff(sessionState.proposal);
  sessionState.message = "";
  drawProducer();
}
function veena() {
  return (
    tr("Створи оригінальну композицію у стилі ") +
    styleNames[documentStore.project.style] +
    ", " +
    documentStore.project.bpm +
    " BPM, " +
    ton(documentStore.project) +
    ", 4/4. " +
    bars(documentStore.project) +
    tr(" тактів. ") +
    moods[documentStore.project.style] +
    ".\n" +
    documentStore.project.sections
      .map(
        (z) =>
          z.start +
          1 +
          "–" +
          (z.start + z.bars) +
          " " +
          sectionLabel(z) +
          " " +
          (documentStore.project.lyrics[z.start] || ""),
      )
      .join("\n") +
    tr("\nГрув ") +
    grooveNames[documentStore.project.groove] +
    ", swing " +
    Math.round(documentStore.project.swing * 100) +
    tr("%. Гармонія ") +
    harmNames[documentStore.project.harm] +
    tr(", форма ") +
    formNames[documentStore.project.form] +
    ". " +
    documentStore.project.dna.map((v, i) => dnaNames[i] + " " + v + "%").join(", ") +
    ".\n" +
    documentStore.project.tracks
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
    sessionState.draft
  );
}

export { approve, ask, busy, describe, dimension, limits, localProducerView, savedPrints, veena };
