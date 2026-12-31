import { cutCurve, editCurves, heldCurves, openCurve } from './automation.ts';
import { moveSectionBack, splitAudioClip } from './clip-regions.ts';
import { bars, unit } from './project-time.ts';

type SectionSong = import('./project.d.ts').Project;
type SectionLane = import('./project.d.ts').Track;
type SectionEvent = import('./project.d.ts').Note;

// A clip that starts before the bar and sounds after it. A tail shorter than a beat stays with its clip.
export const crossesBar = (n: SectionEvent, bar: number) =>
  !!n.src && n.s < bar * 16 - 1e-6 && n.s + n.d >= bar * 16 + 4;

// Cuts the audio clips at a bar, so that one side can move, go or stay silent. The sound does not change.
export function cutAudioAt(x: SectionSong, bar: number, lanes: readonly SectionLane[] = x.tracks) {
  let cuts = 0;
  for (const t of lanes) for (const n of t.notes.filter(n => crossesBar(n, bar))) {
    t.notes.push(splitAudioClip(n, bar * 16, unit(x)));
    cuts++;
  }
  return cuts;
}

// Everything that starts in the section moves with it, one place at a time.
export function shiftSection(x: SectionSong, from: number, to: number) {
  for (let i = from; i > to; i--) moveSectionBack(x, i);
  for (let i = from + 1; i <= to; i++) moveSectionBack(x, i);
}

export function insertBars(x: SectionSong, at: number, id: SectionSong['sections'][number]['id'], count: number) {
  // Curves hold their value through the new bars.
  const start = (x.sections[at]?.start ?? bars(x)) * 16, curves = heldCurves(x, points => openCurve(points, start, count * 16));
  x.sections.push({ id, start: bars(x), bars: count });
  shiftSection(x, x.sections.length - 1, at);
  curves();
}

// Deletes a section with everything that starts in it and closes the gap. A note held from an earlier
// bar loses the part that sounded in the section.
export function deleteSection(x: SectionSong, i: number) {
  const z = x.sections[i], start = z.start * 16, end = start + z.bars * 16, last = x.sections.length - 1;
  let shorter = 0;
  for (const t of x.tracks) for (const n of t.notes) {
    const stop = n.s + n.d;
    if (n.src || n.s >= start || stop <= start + 1e-6) continue;
    n.d = stop <= end ? start - n.s : n.d - (end - start);
    shorter++;
  }
  shiftSection(x, i, last);
  const from = x.sections[last].start, words = !!x.lyrics[from]?.trim();
  const lost = x.tracks.map(t => {
    const notes = t.notes.length, takes = t.takes.length;
    t.notes = t.notes.filter(n => n.s < from * 16);
    t.takes = t.takes.filter(n => n.s < from * 16);
    if (t.regions) t.regions = t.regions.filter(r => r.start < from);
    for (const k of Object.keys(t.auto)) if (+k >= from) delete t.auto[k];
    return { notes: notes - t.notes.length, takes: takes - t.takes.length };
  });
  editCurves(x, points => cutCurve(points, from * 16));
  for (const k of Object.keys(x.lyrics)) if (+k >= from) delete x.lyrics[k];
  x.sections.pop();
  return { lost, shorter, words };
}

export function resizeSection(x: SectionSong, i: number, count: number) {
  const z = x.sections[i], more = count - z.bars;
  if (more > 0) {
    insertBars(x, i + 1, z.id, more);
    x.sections.splice(i + 1, 1);
    z.bars = count;
    return { lost: x.tracks.map(() => ({ notes: 0, takes: 0 })), shorter: 0, words: false };
  }
  x.sections.splice(i + 1, 0, { id: z.id, start: z.start + count, bars: -more });
  z.bars = count;
  const result = deleteSection(x, i + 1), end = z.start + count;
  for (const t of x.tracks) if (t.regions) t.regions = t.regions.map(r =>
    r.start >= z.start && r.start < end && r.start + r.bars > end ? { ...r, bars: end - r.start } : r);
  return result;
}

const heldPastEnd = (x: SectionSong) =>
  x.tracks.flatMap(t => t.notes.filter(n => !n.src && n.s + n.d > bars(x) * 16 + 1e-6));

// Runs an edit that can put a held note at the end of the song and shortens such a note to the end.
export function keepInSong<T>(x: SectionSong, edit: () => T) {
  const known = new Set(heldPastEnd(x)), result = edit();
  const held = heldPastEnd(x).filter(n => !known.has(n));
  for (const n of held) n.d = bars(x) * 16 - n.s;
  return { result, held: held.length };
}
