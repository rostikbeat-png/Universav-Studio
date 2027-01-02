import { createDocumentStore, createEditHistory, createEditorNavigation, createEditorSelection } from './offline-core.ts';

const hosted = document.documentElement.hasAttribute("data-local");
const editorSelection = createEditorSelection();
const editHistory = createEditHistory();
const editorNavigation = createEditorNavigation();
const documentStore = createDocumentStore(editHistory);
// On a server several people can use one browser. It keeps how the page looks and the metronome for everybody, and for
// each person ("favs.<id>") the sounds with a heart.
const ofTheScreen = ["laneHeight", "split8", "browser8", "browserWidth8", "producerWidth8", "producerVisible",
  "clickVolume", "clickAccent", "countIn", "noteGrid"];
const kept = (k) => k !== "config" && (!hosted || ofTheScreen.includes(k) || k.startsWith("favs."));
const pref = (k, d) => {
    if (!kept(k)) return d;
    try {
      return JSON.parse(localStorage.getItem("us2." + k)) ?? d;
    } catch {
      return d;
    }
  },
  remember = (k, v) => {
    if (!kept(k)) return;
    try {
      localStorage.setItem("us2." + k, JSON.stringify(v));
    } catch {}
  };

// Mutable controls shared by more than one panel. These do not belong in the saved document.
const playbackState = {
  loop: false,
  metro: false,
  cursor: 0,
  // Sound of the metronome, bars before a recording and the grid for recorded notes.
  click: { volume: pref("clickVolume", 0.69), accent: pref("clickAccent", true) },
  countIn: pref("countIn", 0),
  noteGrid: pref("noteGrid", true),
};
const sessionState = {
  projects: [],
  saveState: "Збереження…",
  recalled: null,
  armedTrack: undefined,
};
const viewport = {
  mobileOpen: false,
  zoom: 1,
  scrollToBar: false,
};
const editorSettings = {
  velocity: 90,
  duration: 2,
  masterEdit: false,
  slices: [],
  sliceOrder: [],
};
const libraryFilters = {
  loopMood: "",
  cat: "",
  query: "",
  filterKey: "",
  filterTempo: "",
  favOnly: false,
  page: 0,
};
const browserState = {
  drawer: false,
  soundFilter: "",
  soundGroup: "",
  soundPage: 0,
};
const layoutState = {
  split: pref("split8", 0.61),
  loopMode: "project",
  autoFollow: true,
  peakHold: 0,
  curve: "",
  laneHeight: pref("laneHeight", "medium"),
};
const gridSettings = {
  snap: 1,
  spanBars: 4,
};
const soundSource = {
  soundMode: "local",
};
const homeState = {
  archived: [],
  bin: [],
  binState: 'ready',
  section: 'mine',
  search: '',
  scroll: 0,
  renaming: null,
  shelfSort: 'updated',
  compactCards: false,
  leftProducer: false,
  clipMode: '',
};

export { browserState, documentStore, editHistory, editorNavigation, editorSelection, editorSettings,
  gridSettings, homeState, hosted, layoutState, libraryFilters, playbackState, pref, remember,
  sessionState, soundSource, viewport };
