// The only door between the legacy globals and web/ (React). Keep it small.
// Legacy code calls studioBridge.notify() after it changes something React shows.
const studioBridge = (() => {
  const listeners = new Set();
  let snapshot = null;
  const read = () => ({ project: p, rev, sel, bar, tab, language, hosted });
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getSnapshot() { return (snapshot ??= read()); },
    notify() { snapshot = null; for (const fn of listeners) fn(); },
    // All project edits go through commit(): it gives undo, autosave and rollback on error.
    commit: (label, fn, keep) => commit(label, () => fn(p), keep),
    tr: key => tr(key),
    actions: {
      // Add one line per legacy function an island needs, for example:
      // renderFile: index => renderFile(index).catch(fail),
    },
  };
})();
window.studioBridge = studioBridge;
