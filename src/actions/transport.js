import { stop, togglePlay } from '../audio.js';
import { refreshViewport } from '../workspace.js';
import { localDesk } from '../account.js';
import { toggleBrowser } from '../desk.js';
import { dockPane } from '../dock.js';
import { customCycle } from '../session.js';
import { compact, helpPanel, rename, toggleLoop, transportUI } from '../desktop.js';
import { languageControl, toggleLanguage, tr } from '../i18n.js';
import { commit, rec, recall, record } from '../io.js';
import { showMixer } from '../mixing.js';
import { $ } from '../music.js';
import { transpose } from '../offline-core.ts';
import { exportsPanel } from '../panels.js';
import { documentStore, editorNavigation, gridSettings, homeState, hosted, layoutState, playbackState, sessionState, viewport } from '../state.js';
import { fail, goBar, navTo, producerToggle, side, tempo, toneOptions } from '../ui.js';

const transportControls = {
  transportView: () => ({
    bpm: +documentStore.project.bpm.toFixed(2), tone: documentStore.project.key + "-" + documentStore.project.mode,
    tones: toneOptions(), producerVisible: (side && !compact()) || viewport.mobileOpen,
    snap: gridSettings.snap, mode: homeState.clipMode, inStudio: editorNavigation.tab === "studio",
  }),
  cycleView: () => ({ cycle: layoutState.loopMode, range: customCycle?.join("–") }),
  setGrid(value) { gridSettings.snap = value; refreshViewport(); },
  railView() {
    const profile = hosted && localDesk.profile();
    return {
      page: editorNavigation.tab, library: !!$("browser"), pane: dockPane(), language: languageControl(),
      account: profile ? { name: profile.name, remaining: profile.quota.remaining, daily: profile.quota.daily } : null,
    };
  },
  toggleLibrary() {
    if (editorNavigation.tab === "studio") toggleBrowser();
    else navTo("studio");
  },
  // The rail of a small screen is a menu over the page.
  toggleMenu: () => document.querySelector(".frame")?.classList.toggle("menuOpen"),
  closeMenu: () => document.querySelector(".frame")?.classList.remove("menuOpen"),
  changeTempo: value => tempo(value),
  changeTone(value) {
    if (!Object.hasOwn(toneOptions(), value)) return;
    const [key, mode] = value.split("-");
    commit(tr("Транспозиція"), () => transpose(documentStore.project, +key, mode));
  },
  showMixer: () => showMixer(),
  rewind: () => goBar(0),
  togglePlay: () => togglePlay(),
  stopTransport() {
    if (rec?.state === "recording") record().catch(fail);
    stop();
  },
  recordTake: () => record().catch(fail),
  toggleLoop: () => toggleLoop(),
  toggleMetronome() { playbackState.metro = !playbackState.metro; transportUI(); },
  projectIdentity: () => ({ name:documentStore.project.name, saveState: sessionState.saveState }),
  renameProject: () => rename(),
  closeRename: () => $("modal").close(),
  undo: () => recall(),
  redo: () => recall(0,true),
  headerView: () => ({ tab: editorNavigation.tab, hosted, language: languageControl() }),
  navigate: page => navTo(page),
  toggleLanguage: () => toggleLanguage(),
  help: () => helpPanel(),
  openExport: () => exportsPanel(),
  toggleProducer: () => producerToggle(),
};

export { transportControls };
