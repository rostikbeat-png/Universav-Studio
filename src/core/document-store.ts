type StudioDocument = import('./project.d.ts').Project;
type DocumentEntry = import('./edit-history.ts').HistoryEntry;
type DocumentHistory = ReturnType<typeof import('./edit-history.ts').createEditHistory>;

// The scheduler holds the live document by identity. Ordinary edits mutate it
// in place. Opening a session, applying a replacement or restoring history
// publishes a different document through the same revision boundary.
export function createDocumentStore(
  history: DocumentHistory,
  publish?: (project: StudioDocument, revision: number) => void,
) {
  let project: StudioDocument | undefined;
  let revision = -1;
  let active = false;

  function install(next: StudioDocument) {
    project = next;
    revision++;
    publish?.(project, revision);
  }

  return {
    get active() { return active; },
    get project() { return project; },
    get revision() { return revision; },

    open(next: StudioDocument, past?: readonly DocumentEntry[], future?: readonly DocumentEntry[]) {
      active = true;
      history.reset(past, future);
      install(next);
    },

    // The dashboard still needs a blank document for creation defaults.
    // It must never enter undo history or trigger an autosave.
    close(blank: StudioDocument) {
      active = false;
      history.reset();
      install(blank);
    },

    edit(label: string, mutate: (target: StudioDocument) => void, logLine: string, replacement?: StudioDocument) {
      if (!active || !project) throw new Error('No active document');
      const before = history.snapshot(project);
      const target = replacement ?? project;
      try {
        mutate(target);
        target.log = [...target.log.slice(-99), logLine];
      } catch (error) {
        if (target === project) {
          project = structuredClone(before);
          publish?.(project, revision);
        }
        throw error;
      }
      history.record(label, before);
      install(target);
    },

    // The open document becomes a separate project. Undo snapshots follow it, so
    // stepping back cannot return to the identity of the original.
    fork(id: string, rename: (name: string) => string) {
      if (!active || !project) throw new Error('No active document');
      const renamed = (entries: readonly DocumentEntry[]) =>
        entries.map(({ label, x }) => ({ label, x: { ...x, id, name: rename(x.name) } }));
      history.reset(renamed(history.past), renamed(history.future));
      project.id = id;
      project.name = rename(project.name);
      install(project);
    },

    restore(index?: number, redo = false) {
      if (!active || !project) return false;
      const next = history.restore(project, index, redo);
      if (!next) return false;
      install(next);
      return true;
    },
  };
}
