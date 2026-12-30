import { pick } from './composition.ts';
import { keys, mid, nearest } from './music-theory.ts';

type Song = import('./project.d.ts').Project;
type Tonality = Pick<Song, 'key' | 'mode'>;
type PlanTrack = import('./project.d.ts').Track;
type PlanNote = import('./project.d.ts').Note;

// One pattern per style, in the order of the style list. JS \b misses Cyrillic
// boundaries. Match whole names, including compounds such as "поп-хіт".
export const patterns = [
  /тре?п|трап|trap/,
  /drill|др[іи]лл?/,
  /phonk|фонк/,
  /rage|рейдж/,
  /boom[\s‐‑-]*bap|бум[\s‐‑-]*беп/,
  /lo[\s‐‑-]*fi|ло[\s‐‑-]*ф(?:і|ай)?/,
  /pop|поп/,
  /cinema(?:tic)?|кіно(?:струнні)?|кінематограф(?:ічн(?:ий|а|е|і))?|film/,
  /house|хаус/,
  /dnb|drum[\s'’‐‑-]*(?:&|and|n)[\s'’‐‑-]*bass|днб/,
  /techno|техно/,
  /rock|рок/,
  /r\s*&\s*b/,
  /afro(?:beats?)?|dancehall|афро(?:біт)?|денсхол/,
  /ambient|ембієнт/,
].map(re => new RegExp(String.raw`(?:^|[^\p{L}\p{M}\p{N}_])(?:${re.source})(?![\p{L}\p{M}\p{N}_])`, 'iu'));
// Reads a key such as "F# minor" or "Bb мажор". Without one the result is empty.
export function parseKey(q: string): Partial<Tonality> {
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

// What a request in plain words asks for. `length` is in bars, zero `bpm` means that no tempo was given.
export function parseRequest(q: string) {
  const style = patterns.findIndex((re) => re.test(q)),
    bpm = +(
      q
        .match(/(\d{2,3})\s*(bpm|уд)|bpm\s*(\d{2,3})/i)
        ?.filter((v) => /^\d+$/.test(v))[0] || 0
    ),
    length = q.match(/(\d{1,3})\s*(такт|bars|takte)/i),
    time = q.match(/(\d+):(\d\d)/),
    // A style alone asks for a new song, unless the words describe an edit.
    fresh =
      /створи|згенер|новий біт|create|generate|new beat|erstelle|neuen beat/i.test(
        q,
      ) ||
      (style >= 0 && !/прибери|додай|темніш|darker|remove|дубл/i.test(q));
  return {
    fresh,
    style,
    bpm,
    key: parseKey(q),
    length: length ? +length[1] : null,
    seconds: time ? +time[1] * 60 + +time[2] : null,
  };
}

// Moves the melodic parts by the shortest way to another key. Another mode uses the nearest notes of its scale.
export function transpose(x: Tonality & Pick<Song, 'tracks'>, k: number, m: Tonality['mode']) {
  x.tracks.forEach((t) => {
    if (!t.lock && !["audio", "drum"].includes(t.inst))
      for (let n of t.notes) {
        let v = n.n + ((k - x.key + 18) % 12) - 6;
        n.n = m === x.mode ? Math.max(0, Math.min(v, 127)) : nearest(v, k, m);
      }
  });
  x.key = k;
  x.mode = m;
}

// Edits the notes of `x` between the steps `a` and `b` and returns the names of the edits.
// The order of the random draws affects the result for a seed.
export function ruleEdits(
  x: Tonality & Pick<Song, 'tracks' | 'sections'>,
  q: string,
  [a, b]: readonly [number, number],
  r: () => number,
  { tr, isPiano }: { tr: (text: string) => string; isPiano: (t: PlanTrack) => boolean },
) {
  let actions: string[] = [],
    inside = (n: PlanNote) => n.s >= a && n.s < b;
  function edit(i: number, label: string, fn: (notes: PlanNote[]) => PlanNote[]) {
    let t = x.tracks[i];
    if (!t || t.lock || t.inst === "audio") return;
    let existing = t.notes.filter(inside),
      newNotes = fn(structuredClone(existing));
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
      let loc = [...new Set([
        ...x.sections
          .map((z) => (z.start + z.bars) * 16)
          .filter((e) => e > a && e <= b),
        b,
      ])];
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
            t.inst === "sample" && isPiano(t) ? i : -1,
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
  return actions;
}

// Added and removed notes per track, compared by content.
export function noteChanges(old: readonly Pick<PlanTrack, 'notes'>[], tracks: readonly Pick<PlanTrack, 'name' | 'notes'>[]) {
  let rows: string[] = [];
  tracks.forEach((t, i) => {
    let before = old[i]?.notes || [],
      after = t.notes;
    let key = (n: PlanNote) => JSON.stringify(n),
      A = new Set(before.map(key)),
      B = new Set(after.map(key)),
      plus = after.filter((n) => !A.has(key(n))).length,
      minus = before.filter((n) => !B.has(key(n))).length;
    if (plus || minus) rows.push(t.name + " +" + plus + " / −" + minus);
  });
  return rows.join(", ");
}

// Fills new sections with the bars of the old section of the same kind, repeated when it is shorter.
export function followSections(x: Pick<Song, 'sections' | 'tracks'>, old: Song['sections']) {
  const like: Record<string, string> = { d: "h", b: "i" };
  x.tracks.forEach((t) => {
    if (t.lock || t.inst === "audio") return;
    let a = t.notes;
    t.notes = x.sections.flatMap((z) => {
      let orig =
        old.find((o) => o.id === z.id) ||
        old.find((o) => o.id === (like[z.id] || "v")) ||
        old[0];
      return Array.from({ length: z.bars }, (_, j) => j).flatMap((j) => {
        let b = orig.start + (j % orig.bars);
        return a
          .filter((n) => Math.floor(n.s / 16) === b)
          .map((n) => ({ ...n, s: (n.s % 16) + 16 * (z.start + j) }));
      });
    });
  });
}
