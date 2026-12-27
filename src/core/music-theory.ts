type Tonality = Pick<import('./project.d.ts').Project, 'key' | 'mode'>;
type MusicSection = import('./project.d.ts').Section;

export const keys = "C C# D D# E F F# G G# A A# B".split(" ");
export const pitch = (n: number) => keys[n % 12] + (Math.floor(n / 12) - 1);
export const scale = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] };

export const schemes = [
    "hivhbf",
    "ivhvhf",
    "hvbhvf",
    "ibdvdif",
    "ivhbdhf",
    "ivbhvf",
    "ivhvdhf",
  ];

export function sections(s: number, len: number): MusicSection[] {
  // Keep the sections that fit. Each needs at least one full bar.
  let a = schemes[s].slice(0, len).split("") as MusicSection["id"][],
    w = a.map((c): number =>
      c === "v" ? 4 : c === "h" || c === "d" ? 3 : c === "b" ? 2 : 1,
    ),
    total = w.reduce((x, y) => x + y),
    start = 0;
  return a.map((id, i) => {
    let end =
      i === a.length - 1
        ? len
        : Math.max(start + 1, Math.min(
            Math.round(
              (w.slice(0, i + 1).reduce((x, y) => x + y) * len) / total,
            ),
            len - a.length + i + 1,
          ));
    let t = { id, start, bars: end - start };
    start = end;
    return t;
  });
}

// Scale degrees are zero-based and can extend below the root.
export const mid = (x: Tonality, d: number, base = 48) =>
  base + x.key + scale[x.mode][(d + 700) % 7] + 12 * Math.floor(d / 7);

// Ascending MIDI order breaks equal-distance ties toward the lower pitch.
export function nearest(n: number, key: number, mode: Tonality["mode"]) {
  return Array.from({ length: 128 }, (_, i) => i)
    .filter((m) => scale[mode].includes((m + 120 - key) % 12))
    .sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
}
