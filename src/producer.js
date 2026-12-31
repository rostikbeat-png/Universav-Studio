import { tr } from './i18n.js';
import { bank, compose, copy, credits, dnaNames, fingerprint, formNames, fxnames, grooveNames, harmNames, instruments, moods,
  num, palette, schemeNames, sectionLabel, seed, soundName, styleNames, ton, uniq } from './music.js';
import { bars, followSections, parseRequest, pitch, rand, ruleEdits, secAt, sections, timbre, transpose } from './offline-core.ts';
import { documentStore, editorNavigation, sessionState } from './state.js';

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
// An edit of the open song by the rules of the studio, as a copy. Nothing is changed here. The place is optional:
// a track and bars, one-based, the last bar included. Everything outside of it stays as it is.
function localPlan(q, place = null, s = seed()) {
  const project = documentStore.project, x = copy(project), r = rand(s);
  const a = place?.from ? (place.from - 1) * 16 : 0, b = place?.to ? place.to * 16 : bars(x) * 16;
  const { bpm, key } = parseRequest(q);
  const actions = ruleEdits(x, q, [a, b], r, {
    tr,
    isPiano: (t) => bank[t.sample]?.cat === "Піаніно",
  });
  if (place?.track) x.tracks = x.tracks.map((t, i) => i === place.track - 1 ? t : copy(project.tracks[i]));
  if (!place && !project.tracks.some((t) => t.lock)) {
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
  if (JSON.stringify(x) === JSON.stringify(project)) throw Error(tr("У цій області немає змін. Спробуйте іншу секцію."));
  return { x, a, b, msg: uniq(actions).join(" · ") };
}
// Another structure, other sounds or other melodies of this song, as a copy. Nothing is changed here.
function variant(k) {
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
  return { x, a: 0, b: bars(x) * 16, msg: describe(x) };
}
// The song in words, for another program. `note`: what is typed in the chat now.
function veena(note = "") {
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
    note
  );
}

export { describe, limits, localPlan, savedPrints, variant, veena };
