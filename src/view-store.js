import { analysisResult } from './analysis.js';
import { language } from './i18n.js';
import { colors } from './music.js';
import { documentStore, editorNavigation, editorSelection, hosted } from './state.js';

// An edit can change the document in place. Invalidate the snapshot before notifying selectors.
const listeners = new Set();
let viewSnapshot = null;

function subscribeView(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getViewSnapshot() {
  return viewSnapshot ??= {
    project: documentStore.project, rev: documentStore.revision, sel: editorSelection.track,
    bar: editorNavigation.bar, tab: editorNavigation.tab, language, hosted, colors, analysisResult,
  };
}

function notifyViews() {
  viewSnapshot = null;
  for (const listener of listeners) listener();
}

export { getViewSnapshot, notifyViews, subscribeView };
