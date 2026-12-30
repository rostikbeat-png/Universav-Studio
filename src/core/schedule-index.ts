import type { Note } from './project.d.ts';

// Keep source order even for unsorted MIDI imports. Only a live playback owns this
// index. The editor invalidates a moved note's array, not the whole song.
const stepsPerBucket = 4;
const directScanLimit = 16;
const maxBucketSpan = 8;
const empty: readonly number[] = [];
type Notes = readonly Note[];
type Entry = { length: number; buckets: Map<number, number[]> };

function indexNotes(notes: Notes): Entry {
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < notes.length; i++) {
    const key = Math.floor(notes[i].s / stepsPerBucket);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(i);
    else buckets.set(key, [i]);
  }
  return { length: notes.length, buckets };
}

export function createScheduleIndex(lanes: readonly { notes: Notes }[]) {
  const tracks = new WeakMap<Notes, Entry>();

  // Build before the start time is chosen so setup cannot consume playback lookahead.
  for (const { notes } of lanes) {
    if (notes.length > directScanLimit) tracks.set(notes, indexNotes(notes));
  }

  function candidates(notes: Notes, start: number, end: number, swing = 0): Iterable<number> {
    if (!notes.length || end <= start) return empty;
    // Swing shifts odd integer positions only. Expand the raw range conservatively
    // and let the scheduler apply its exact half-open time check as usual.
    const first = Math.floor((start - Math.max(0, swing)) / stepsPerBucket);
    const last = Math.ceil((end - Math.min(0, swing)) / stepsPerBucket) - 1;
    if (notes.length <= directScanLimit || last - first > maxBucketSpan) return notes.keys();

    let entry = tracks.get(notes);
    if (!entry || entry.length !== notes.length) {
      entry = indexNotes(notes);
      tracks.set(notes, entry);
    }
    const { buckets } = entry;
    if (first === last) return buckets.get(first) ?? empty;

    // A window can straddle a beat. Merging must not reorder simultaneous
    // events or mutate the cached buckets.
    const merged: number[] = [];
    for (let key = first; key <= last; key++) {
      const bucket = buckets.get(key);
      if (!bucket) continue;
      // For a dense passage it is cheaper to keep the original sequence.
      if (merged.length + bucket.length > notes.length / 2) return notes.keys();
      for (const i of bucket) merged.push(i);
    }
    return merged.sort((a, b) => a - b);
  }

  return { candidates, invalidate: (notes: Notes) => tracks.delete(notes) };
}
