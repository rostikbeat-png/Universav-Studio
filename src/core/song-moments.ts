import type { Note } from './project.d.ts';

// What a playing song shows on the page and when. Positions are steps, `began` and `now` are milliseconds of the page.
export interface Way {
  // Where playback began, where a loop goes back to, and the end.
  from: number;
  first: number;
  end: number;
  loops: boolean;
  // Milliseconds of one step.
  step: number;
}
type Notes = readonly Pick<Note, 's' | 'n' | 'v' | 'muted'>[];

// Where the song is now. Before its first sound, during a count-in, this is a place before `from`.
export function songPlace({ from, first, end, loops, step }: Way, began: number, now: number) {
  const place = from + (now - began) / step;
  return loops && place >= end ? first + (place - end) % (end - first) : place;
}

// The part of the song to show next: from the end of the part shown before (`seen`) to a little ahead of `now`.
export function nextPart({ first, end, loops }: Way, seen: number, now: number, ahead: number): [number, number] {
  const until = Math.min(end, now + ahead);
  // A loop has gone back to its start.
  if (now < seen - ahead - 1) seen = loops ? first : now;
  // A page in the background is not drawn. Nobody needs the notes of that time afterwards.
  return [until - seen > ahead + 8 ? now : seen, until];
}

// The strongest note that begins in this part, and when. `pitch` asks for one sound only, for example the kick.
export function strongestHit(notes: Notes, near: Iterable<number>, swing: number, [start, end]: readonly [number, number], pitch?: number) {
  let hit: { at: number; force: number } | null = null;
  for (const i of near) {
    const note = notes[i];
    if (!note || note.muted || pitch !== undefined && note.n !== pitch) continue;
    const at = note.s + (Number.isInteger(note.s) && note.s % 2 ? swing : 0);
    if (at >= start && at < end && (!hit || note.v > hit.force)) hit = { at, force: note.v };
  }
  return hit;
}
