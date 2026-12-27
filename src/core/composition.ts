type CompositionProject = import('./project.d.ts').Project;
type Composition = Pick<CompositionProject,
  'dna' | 'groove' | 'harm' | 'form' | 'variant' | 'scheme' | 'key' | 'mode' | 'sections'
> & {
  tracks: Pick<import('./project.d.ts').Track, 'notes' | 'lock'>[];
};

interface CompositionTools {
  bars: typeof import('./project-time.ts').bars;
  secAt: typeof import('./project-time.ts').secAt;
  mid: typeof import('./music-theory.ts').mid;
  clamp: (value: number, min: number, max: number) => number;
  range: (length: number) => number[];
  uniq: (values: number[]) => number[];
}

export const pick = <T>(a: readonly T[], r: () => number) => a[Math.floor(r() * a.length)];

export function rand(s: number) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const grooves = [
  [0, 6, 10, 15],
  [0, 7, 10, 14],
  [0, 3, 8, 11],
  [0, 4, 7, 10, 12],
  [0, 6, 8, 13],
  [0, 5, 10],
  [0, 6, 8, 12],
  [0, 10],
  [0, 4, 8, 12],
  [0, 10, 13],
  [0, 4, 8, 12],
  [0, 7, 8, 10],
  [0, 7, 11],
  [0, 3, 7, 10, 14],
  [0],
];

export const progress = [
  [0, 5, 2, 6],
  [0, 3, 6, 0],
  [0, 5, 3, 4],
  [0, 2, 5, 3],
  [0, 6, 5, 4],
  [0, 2, 3, 5],
];

// The editor and CoProducer share this generator. Random draw order affects saved seeds.
export function createComposer({ bars, secAt, mid, clamp, range, uniq }: CompositionTools) {
  return function compose(x: Composition, s: number) {
    const r = rand(s),
      [dark, en, de, odd, space] = x.dna.map((v) => v / 100),
      g = x.groove,
      h = x.harm,
      f = x.form;
    let pattern = grooves[g].slice(),
      variant = x.variant;
    if (variant % 3 === 1) pattern.push([2, 5, 9, 11, 15][variant % 5]);
    if (variant % 3 === 2)
      pattern = pattern.map((k, j) => (j === 1 ? (k + 1) % 16 : k));
    pattern = uniq(pattern).sort((a, b) => a - b);
    let motif = range(5).map((_, i) =>
      f === 4
        ? i
        : f === 3 && i < 3
          ? 2
          : f === 2
            ? pick([0, 5, 7, 9], r)
            : Math.floor(r() * 7),
    );
    motif[0] = pick([0, 2, 4], r);
    x.tracks.slice(0, 6).forEach((t) => {
      if (!t.lock) t.notes = [];
    });
    function add(i: number, s: number, n: number, d: number, v: number, other: { glide?: number } = {}) {
      if (!x.tracks[i].lock)
        x.tracks[i].notes.push({
          s,
          n: clamp(n, 0, 127),
          d: Math.min(d, bars(x) * 16 - s),
          v: clamp(+v.toFixed(3), 0.015, 1),
          ...other,
        });
    }
    for (let b = 0; b < bars(x); b++) {
      let a = b * 16,
        z = secAt(x, b)!,
        j = b - z.start,
        id = z.id,
        hot = "hd".includes(id) || (id === "f" && x.scheme === 6),
        quiet = id === "i" || id === "b",
        end = j === z.bars - 1,
        deg = progress[h][b % 4],
        half = (x.scheme === 4 && id === "d") || [0, 1, 2, 3, 7].includes(g),
        root = mid(x, deg),
        ch = [root, mid(x, deg + 2), mid(x, deg + 4)],
        pulse = hot ? 1 : id === "v" ? 0.76 : 0.56;
      if (h === 1 && b % 4 === 1) ch[1] = root + 4;
      if (h === 2 && b % 4 === 3) ch[1] = root + (x.mode === "minor" ? 4 : 3);
      if (h === 5 && id === "b") ch = [root + 1, root + 5, root + 8];
      if (id !== "d" || j % 2 === 0)
        ch.forEach((n, i) => {
          add(2, a + i * 0.07, n, hot ? 6 : 11, 0.51 * pulse);
          if (hot) add(2, a + 9 + i * 0.05, n, 4, 0.34);
        });
      if (quiet || hot || id === "f")
        ch.slice(0, 2).forEach((n) => add(4, a, n + 12, 15.7, 0.34));
      if (!quiet || (id === "b" && x.scheme !== 5 && j % 2 === 1)) {
        let kicks = pattern.filter((k) => !k || r() < 0.72 + de * 0.45);
        if (end && id !== "f") kicks = kicks.filter((k) => k < 13);
        if (g === 14 || (id === "f" && !hot)) kicks = [0];
        for (let k of kicks) add(0, a + k, 36, 1.3, 0.74 + en * 0.21);
        if (g !== 14 && !(id === "f" && !hot)) {
          for (let k of half ? [8] : [4, 12])
            add(0, a + k, 38, 1, 0.69 + en * 0.18);
          for (
            let k = 0;
            k < 16;
            k += g === 9 || (g === 3 && hot) || de > 0.78 ? 1 : 2
          )
            if (r() < 0.48 + en * 0.55)
              add(
                0,
                a + k,
                k % 4 === 2 && g === 8 ? 46 : 42,
                0.7,
                (k % 4 ? 0.32 : 0.49) * (0.65 + r() * 0.48),
              );
          if (end)
            for (let k of [13, 14.5, 15, 15.5])
              add(0, a + k, 38, 0.4, 0.22 + 0.08 * (k - 13));
        }
        let bass =
          h === 3 ? 24 + x.key : h === 4 ? 36 + x.key - (b % 4) : ch[0] - 24;
        if (bass < 28) bass += 12;
        if (bass > 42) bass -= 12;
        kicks.forEach((k, i) => {
          let d = (kicks[i + 1] ?? 16) - k;
          add(
            1,
            a + k,
            bass + (k >= 10 && r() < 0.22 ? 12 : 0),
            d * (0.66 + r() * 0.31),
            0.69 + r() * 0.2,
            { glide: k >= 10 && r() < 0.36 ? 5 : 0 },
          );
        });
      }
      let steps = [
        [0, 3, 6, 11, 14],
        [1, 4, 7, 10, 13],
        [0, 2, 6, 9, 12],
        [0, 3, 6, 10, 14],
        [0, 4, 7, 10, 13],
      ][f];
      if (id !== "b" || j % 2 === 0)
        steps.forEach((k, i) => {
          if (
            i &&
            r() > (hot ? 0.96 : quiet ? 0.44 : 0.7) + de * 0.36 - space * 0.43
          )
            return;
          let v =
            motif[(i + (f === 0 && j % 2 ? 2 : 0)) % 5] +
            (j % 4 === 2 ? 2 : 0) +
            (r() < odd * 0.1 ? 7 : 0);
          if (id === "f" || (end && i >= 3)) v = 0;
          add(
            3,
            a + k,
            mid(x, v, 60) - (dark > 0.8 ? 12 : 0),
            Math.min(16 - k, 1.2 + r() * 2),
            (0.44 + r() * 0.23) * pulse,
          );
        });
      if (!quiet)
        for (let k of [3, 7, 11, 15])
          if (r() < 0.16 + de * 0.52) add(5, a + k, 42, 0.7, 0.14 + r() * 0.18);
      if (end) add(5, a + 12, 49, 4, 0.42);
      if (!j) add(5, a, 46, 5, 0.3);
    }
  };
}
