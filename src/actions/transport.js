import { stop, togglePlay } from '../audio.js';
import { compact, helpPanel, rename, toggleLoop, transportUI } from '../desktop.js';
import { languageControl, toggleLanguage, tr } from '../i18n.js';
import { commit, rec, recall, record } from '../io.js';
import { showMixer } from '../mixing.js';
import { $ } from '../music.js';
import { transpose } from '../offline-core.ts';
import { exportsPanel } from '../panels.js';
import { documentStore, editorNavigation, hosted, playbackState, sessionState, viewport } from '../state.js';
import { fail, goBar, navTo, producerToggle, side, tempo, toneOptions } from '../ui.js';

const transportControls = {
  transportView: () => ({
    bpm: +documentStore.project.bpm.toFixed(2), tone: documentStore.project.key + "-" + documentStore.project.mode,
    tones: toneOptions(), producerVisible: (side && !compact()) || viewport.mobileOpen,
  }),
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
