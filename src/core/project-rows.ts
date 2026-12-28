type RowProject = import('./project.d.ts').Project;
type RowHistory = import('./edit-history.ts').HistoryEntry[];

export interface ProjectRow {
  id: string;
  x: RowProject;
  history: RowHistory;
  updated: number;
  // Changes with every write. Rows from earlier versions do not have it.
  stamp?: string;
  removed?: number;
}

export function rowStamp(row: ProjectRow) {
  return row.stamp ?? 'u' + (row.updated ?? 0);
}

// Offline projects are shared by all tabs. Reading the stored row and writing the
// new one happen in one IndexedDB transaction, which the browser never interleaves
// with a write from another tab. A write is accepted only if the stored version is
// one that this tab opened or wrote itself.
export function createProjectRows(open: () => IDBObjectStore) {
  const bases = new Map<string, Set<string>>();
  const based = (row: ProjectRow) => !!bases.get(row.id)?.has(rowStamp(row));

  function change<T>(id: string, step: (row: ProjectRow | undefined, rows: IDBObjectStore) => T) {
    return new Promise<T>((ok, no) => {
      const rows = open(), { transaction } = rows, read = rows.get(id);
      let result: T, failure: unknown;
      read.onsuccess = () => {
        try { result = step(read.result, rows); }
        catch (error) { failure = error; transaction.abort(); }
      };
      transaction.oncomplete = () => ok(result);
      transaction.onabort = () => no(failure ?? transaction.error);
    });
  }

  return {
    based,

    // The tab now edits exactly this version.
    opened(row: ProjectRow) { bases.set(row.id, new Set([rowStamp(row)])); },

    // Resolves to the version of another tab when the row was not written.
    write(row: ProjectRow) {
      return change(row.id, (stored, rows) => {
        if (stored && !based(stored)) return stored;
        const known = bases.get(row.id) ?? new Set();
        bases.set(row.id, known.add(rowStamp(row)));
        rows.put(row);
        return undefined;
      });
    },

    // Rename, trash and restore apply to the stored version, not to a list read earlier.
    update(id: string, edit: (stored: ProjectRow | undefined) => ProjectRow) {
      return change(id, (stored, rows) => {
        const next = edit(stored);
        if (stored && based(stored)) bases.get(id)!.add(rowStamp(next));
        rows.put(next);
        return next;
      });
    },

    // Deletes only a project that is still in the trash.
    purge(id: string) {
      return change(id, (stored, rows) => {
        if (stored && !stored.removed) return false;
        rows.delete(id);
        return true;
      });
    },
  };
}
