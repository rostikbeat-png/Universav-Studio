type Project = import('./project.d.ts').Project;

export interface HistoryEntry {
  label: string;
  x: Project;
}

const undoLimit = 18;
const savedLimit = 12;

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  const u = a as Record<string, unknown>, v = b as Record<string, unknown>;
  const keys = Object.keys(u), others = Object.keys(v);
  if (keys.length !== others.length) return false;
  // The order of keys counts: undo must restore exactly the same file.
  for (let i = 0; i < keys.length; i++) if (keys[i] !== others[i] || !sameValue(u[keys[i]], v[keys[i]])) return false;
  return true;
}

// The document stays mutable during editing, the snapshots never change. Most edits touch one track,
// so a snapshot uses the unchanged tracks of the previous one instead of copying them again.
// structuredClone and IndexedDB keep such shared objects shared, which makes saving cheap too.
export function createEditHistory() {
  let past: HistoryEntry[] = [];
  let future: HistoryEntry[] = [];
  // Copies for saving, one for each track snapshot. The entries disappear together with the snapshots.
  const saved = new WeakMap<Project['tracks'][number], Project['tracks'][number]>();

  function detached(x: Project): Project {
    const tracks = x.tracks.map(track => {
      let copy = saved.get(track);
      if (!copy) saved.set(track, copy = structuredClone(track));
      return copy;
    });
    return { ...structuredClone({ ...x, tracks: [] }), tracks };
  }

  function snapshot(project: Project): Project {
    const known = past.at(-1)?.x.tracks ?? [];
    const tracks = project.tracks.map((track, i) =>
      known[i] && sameValue(known[i], track) ? known[i] : structuredClone(track));
    // The spread keeps the order of keys, `tracks` stays where it was.
    return { ...structuredClone({ ...project, tracks: [] }), tracks };
  }

  return {
    get past(): readonly HistoryEntry[] { return past; },
    get future(): readonly HistoryEntry[] { return future; },

    reset(entries: readonly HistoryEntry[] = [], redo: readonly HistoryEntry[] = []) {
      past = entries.slice(-undoLimit);
      future = redo.slice(-undoLimit);
    },

    // Read-only state of the project. Clone it before editing.
    snapshot,

    record(label: string, before: Project) {
      past.push({ label, x: before });
      if (past.length > undoLimit) past.shift();
      future = [];
    },

    // Rewinding to a named entry discards the intervening edits as a single step.
    restore(current: Project, index = past.length - 1, redo = false) {
      const source = redo ? future : past;
      const target = redo ? past : future;
      const at = redo ? source.length - 1 : index;
      if (!Number.isInteger(at) || at < 0 || at >= source.length) return;
      const entry = source[at];
      const before = snapshot(current);
      source.length = at;
      target.push({ label: entry.label, x: before });
      // The result becomes the live document, so it must not share anything with a snapshot.
      // A track that is the same in both states moves over from the old live document, only the others are copied.
      const tracks = entry.x.tracks.map((track, i) =>
        track === before.tracks[i] ? current.tracks[i] : structuredClone(track));
      return { ...structuredClone({ ...entry.x, tracks: [] }), tracks };
    },

    // The saved project and its history. Unchanged tracks are shared inside the result, never with the editor.
    forSave(project: Project): { x: Project; history: HistoryEntry[] } {
      return { x: detached(snapshot(project)), history: past.slice(-savedLimit).map(({ label, x }) => ({ label, x: detached(x) })) };
    },
  };
}
