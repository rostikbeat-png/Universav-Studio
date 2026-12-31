import { editCurves, repeatCurve, swapCurve } from './automation.ts';
import { bars } from './project-time.ts';

type ClipNote = import('./project.d.ts').Note;
type ClipTrack = import('./project.d.ts').Track;
type SongParts = Pick<import('./project.d.ts').Project, 'sections' | 'tracks' | 'lyrics'> & { master?: import('./project.d.ts').Project['master'] };
type SongSpan = Readonly<{ start: number; bars: number }>;

// MIDI clips of a track. Saved clips come first, bars with notes outside them form clips of their own.
// A clip never crosses the end of its section.
export function trackRegions(t: Pick<ClipTrack, 'notes'> & { regions?: unknown }, sections: readonly SongSpan[]) {
  const list: { start: number; bars: number }[] = [], occupied = new Set(t.notes.map(n => Math.floor(n.s / 16)));
  const saved = new Map((Array.isArray(t.regions) ? t.regions as (Partial<SongSpan> | null)[] : [])
    .filter((r): r is SongSpan => Number.isInteger(r?.start) && Number.isInteger(r!.bars) && r!.bars! > 0)
    .map(r => [r.start, r.bars]));
  for (const z of sections) {
    const end = z.start + z.bars;
    for (let start = z.start; start < end;) {
      let next = start + 1;
      const length = saved.get(start);
      if (length) next = Math.min(end, start + length);
      else if (occupied.has(start)) {
        while (next < end && occupied.has(next) && !saved.has(next)) next++;
      } else { start++; continue; }
      list.push({ start, bars: next - start });
      start = next;
    }
  }
  return list;
}

export const containsBar = (r: SongSpan, b: number) => b >= r.start && b < r.start + r.bars;

// Shortens an audio clip to the part before `cut` and returns the part after it. Positions are steps,
// `from` and `to` are seconds in the file. A reversed clip plays the end of its file first.
export function splitAudioClip(clip: ClipNote, cut: number, stepSeconds: number): ClipNote {
  const start = clip.s, end = start + clip.d;
  const from = clip.from || 0, to = clip.to ?? (from + clip.d * stepSeconds);
  const point = from + (to - from) * (clip.rev ? end - cut : cut - start) / (end - start);
  const right: ClipNote = { ...clip, s: cut, d: end - cut, fadeIn: .003 };
  delete right.cross;
  clip.fadeOut = .006;
  clip.d = cut - start;
  if (clip.rev) { clip.from = point; right.to = point; }
  else { clip.to = point; right.from = point; }
  return right;
}

// Swaps a section with the one before it. Notes, takes, clips, automation and lyrics move by their start.
export function moveSectionBack(x: SongParts, i: number) {
  const a = x.sections[i - 1], b = x.sections[i];
  const move = (s: number) =>
    s < a.start || s >= b.start + b.bars ? s : s < b.start ? s + b.bars : s - a.bars;
  const byBar = <T>(values: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(values).map(([k, v]) => [move(+k), v]));
  x.tracks.forEach(t => {
    if (t.regions) t.regions = t.regions.map(r => ({ ...r, start: move(r.start) }));
    // The same note object can be in both lists.
    for (const n of new Set([...t.notes, ...t.takes])) n.s = move(n.s / 16) * 16;
    t.auto = byBar(t.auto);
  });
  const end = bars(x) * 16;
  editCurves(x, points => swapCurve(points, a.start * 16, b.start * 16, (b.start + b.bars) * 16, end));
  x.lyrics = byBar(x.lyrics);
  b.start = a.start;
  a.start += b.bars;
  x.sections.splice(i - 1, 2, b, a);
}

// Adds a copy of a section with its notes, clips, volume and lyrics after the last bar.
export function copySectionToEnd(x: SongParts, i: number) {
  const z = x.sections[i], length = bars(x);
  for (const t of x.tracks) {
    if (t.regions) t.regions.push(...t.regions.filter(r => containsBar(z, r.start))
      .map(r => ({ ...r, start: r.start + length - z.start })));
    t.notes.push(...t.notes.filter(n => n.s >= z.start * 16 && n.s < (z.start + z.bars) * 16)
      .map(n => ({ ...n, s: n.s + (length - z.start) * 16 })));
    if (Object.hasOwn(t.auto, z.start)) t.auto[length] = t.auto[z.start];
  }
  editCurves(x, points => repeatCurve(points, z.start * 16, (z.start + z.bars) * 16, length * 16));
  x.sections.push({ ...z, start: length });
  x.lyrics[length] = x.lyrics[z.start] || '';
}
