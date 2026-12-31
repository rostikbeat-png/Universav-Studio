import { accountControls } from './actions/account.js';
import { audioControls } from './actions/audio.js';
import { dialogsControls } from './actions/dialogs.js';
import { editorControls } from './actions/editor.js';
import { libraryControls } from './actions/library.js';
import { liveControls } from './actions/live.js';
import { mixControls } from './actions/mix.js';
import { producerControls } from './actions/producer.js';
import { timelineControls } from './actions/timeline.js';
import { transportControls } from './actions/transport.js';
import { tr } from './i18n.js';
import { commit } from './io.js';
import { documentStore } from './state.js';
import { getViewSnapshot, notifyViews, subscribeView } from './view-store.js';

// The React components share this module instance with the editor.
const studio = {
  subscribe: subscribeView,
  getSnapshot: getViewSnapshot,
  notify: notifyViews,
  commit: (label, fn, keep) => commit(label, () => fn(documentStore.project), keep),
  tr,
  actions: {
    ...timelineControls,
    ...dialogsControls,
    ...editorControls,
    ...transportControls,
    ...producerControls,
    ...accountControls,
    ...libraryControls,
    ...audioControls,
    ...liveControls,
    ...mixControls,
  },
};

export { studio };
