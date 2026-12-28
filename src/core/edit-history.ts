export interface HistoryEntry {
  label: string;
  x: import('./project.d.ts').Project;
}

const undoLimit = 18;
const savedLimit = 12;

// The document stays mutable during editing. Each entry owns a detached snapshot.
export function createEditHistory() {
  let past: HistoryEntry[] = [];
  let future: HistoryEntry[] = [];

  return {
    get past(): readonly HistoryEntry[] { return past; },
    get future(): readonly HistoryEntry[] { return future; },

    reset(entries: readonly HistoryEntry[] = [], redo: readonly HistoryEntry[] = []) {
      past = entries.slice(-undoLimit);
      future = redo.slice(-undoLimit);
    },

    record(label: string, before: HistoryEntry['x']) {
      past.push({ label, x: before });
      if (past.length > undoLimit) past.shift();
      future = [];
    },

    // Rewinding to a named entry discards the intervening edits as a single step.
    restore(current: HistoryEntry['x'], index = past.length - 1, redo = false) {
      const source = redo ? future : past;
      const target = redo ? past : future;
      const at = redo ? source.length - 1 : index;
      if (!Number.isInteger(at) || at < 0 || at >= source.length) return;
      const entry = source[at];
      const snapshot = structuredClone(current);
      source.length = at;
      target.push({ label: entry.label, x: snapshot });
      return entry.x;
    },

    forSave() {
      return structuredClone(past.slice(-savedLimit));
    },
  };
}
