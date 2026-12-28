type SelectionTrack = import('./project.d.ts').Track;

// Editor-only state. Never serialize it with the document or its undo snapshots.
export function createEditorSelection() {
  const picked = new Set<number>();
  let owner: SelectionTrack | null = null;
  let note: number | null = null;

  function clearNotes() {
    note = null;
    owner = null;
    picked.clear();
  }

  return {
    track: 0,
    clip: 0,
    get note() { return note; },
    set note(index: number | null) {
      note = index;
    },
    get picked(): ReadonlySet<number> { return picked; },
    clearNotes,
    reset(track: number, clip = 0) {
      this.track = track;
      this.clip = clip;
      clearNotes();
    },
    select(track: SelectionTrack, index: number, extend = false) {
      if (!extend || owner !== track) clearNotes();
      owner = track;
      picked.add(index);
      note = index;
    },
    deselect(index: number) {
      picked.delete(index);
      note = Array.from(picked).at(-1) ?? null;
    },
    indices(track: SelectionTrack) {
      if (owner !== track) clearNotes();
      return Array.from(picked).filter(i => track.notes[i]);
    },
    afterRestore(tracks: readonly SelectionTrack[]) {
      const track = Math.max(0, Math.min(this.track, tracks.length - 1));
      const lane = tracks[track];
      this.reset(track, lane?.inst === 'audio' && lane.notes[this.clip] ? this.clip : 0);
    },
  };
}
