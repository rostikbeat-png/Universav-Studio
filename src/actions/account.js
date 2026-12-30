import { localDesk } from '../account.js';
import { stop } from '../audio.js';
import { stopSound } from '../desk.js';
import { recall, save } from '../io.js';
import { $ } from '../music.js';
import { blank, duplicate, snapshot } from '../panels.js';
import { filterHome, openStems, shelfDo, shelfMap, shelfRows, shelfSearch, showBin } from '../session.js';
import { documentStore, editHistory, homeState } from '../state.js';
import { fail, navTo } from '../ui.js';

const accountControls = {
  accountView: () => localDesk.accountView(),
  logout: () => localDesk.logout().catch(fail),
  rescueProject: (id, discard) => localDesk.rescue(id, discard),
  creditsView: () => localDesk.credits(),
  storageView: () => localDesk.storage(),
  analyzeArrangement: () => localDesk.analyze().catch(fail),
  authView: () => localDesk.authView(),
  authMode: register => localDesk.auth(register),
  signIn: values => localDesk.signIn(values),
  googleEnabled: async () => !!(await localDesk.api("auth/providers")).google,
  googleSignIn: async () => (await localDesk.api("auth/google/start", "POST", {})).url,
  projectHistory: () => ({ name: documentStore.project.name, log: documentStore.project.log.join("\n"), labels: editHistory.past.map(h => h.label) }),
  saveProject() {
    save();
    localDesk.flush().catch(fail);
  },
  snapshot: () => snapshot(),
  duplicate: () => duplicate(),
  restoreHistory: index => recall(index),
  projectCards: () => ({ compact: homeState.compactCards, rows: shelfRows.map(shelfMap) }),
  newProject: () => blank(),
  projectAction: (index, action) => shelfDo(index, action).catch(fail),
  homeFilters: () => ({ search: shelfSearch, sort: homeState.shelfSort }),
  searchProjects: value => filterHome(value),
  sortProjects(value) {
    homeState.shelfSort = value;
    filterHome(shelfSearch);
  },
  switchProjectView() {
    homeState.compactCards = !homeState.compactCards;
    $("shelf").classList.toggle("list", homeState.compactCards);
  },
  refreshProjects: () => localDesk.refresh().catch(fail),
  hasEditor: () => documentStore.active,
  returnToEditor: () => navTo("studio"),
  openStems: () => openStems(),
  stopPreview() { stop(); stopSound(); },
  showBin: () => showBin().catch(fail),
  importFiles: () => $('files').click(),
};

export { accountControls };
