type ComparisonTrack = Pick<import('./project.d.ts').Track,
  'inst' | 'wave' | 'second' | 'cut' | 'detune' | 'sample' | 'map' | 'notes' | 'rack'>;
type ComparisonProject = Pick<import('./project.d.ts').Project,
  'bpm' | 'key' | 'mode' | 'sections'> & { tracks: readonly ComparisonTrack[] };

export type ProjectFingerprint = [
  bpm: number, tonality: string, structure: string, chords: number[],
  intervals: number[], drums: string[], sounds: string[], effects: string[],
];

export const timbre = (t: ComparisonTrack) =>
  [
    t.inst,
    t.wave,
    t.second,
    Math.round(Number(t.cut) / 180),
    t.detune,
    t.sample,
    ...Object.values(t.map),
  ].join("/");
// The editor stores this tuple alongside recent projects. Preserve field order and labels.
export function projectFingerprint(x: ComparisonProject, keys: readonly string[]): ProjectFingerprint {
  const seq = (i: number) =>
      x.tracks[i].notes.slice().sort((a, b) => a.s - b.s || a.n - b.n),
    mel = seq(3);
  return [
    x.bpm,
    keys[x.key] + (x.mode === "minor" ? " мінор" : " мажор"),
    x.sections.map((s) => s.id + s.bars).join(""),
    seq(2).map((n) => n.n % 12),
    mel.map((n, i) => n.n - (mel[i - 1] || n).n),
    seq(0).map((n) => (n.s % 16) + "-" + n.n),
    x.tracks.slice(0, 6).map(timbre),
    x.tracks.slice(0, 6).map((t) => JSON.stringify(t.rack)),
  ];
}
export function similarity(a: ProjectFingerprint, b: ProjectFingerprint) {
  const weights = [6, 6, 17, 14, 16, 15, 16, 10];
  return Math.round(a.reduce<number>((sum, value, i) => {
    const other = b[i];
    if (!Array.isArray(value) || !Array.isArray(other))
      return sum + weights[i] * Number(value === other);
    const length = Math.max(value.length, other.length);
    const matches = value.filter((item, j) => item === other[j]).length;
    return sum + weights[i] * (length ? matches / length : 1);
  }, 0));
}
