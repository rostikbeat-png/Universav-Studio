import { localDesk } from '../account.js';
import { demoView, exportEverything, homeView, playDemo, playTemplate, projectAction, saveProjectName, searchProjects, showSection,
  showTemplates, sortProjects, startProject, switchProjectView, tellProducer, templatesView, trashAction, useTemplate } from '../home.js';
import { toggleLanguage, tr } from '../i18n.js';
import { recall, save } from '../io.js';
import { $, blankProject } from '../music.js';
import { duplicate, snapshot } from '../panels.js';
import { startWishes } from '../templates.js';
import { openStems } from '../session.js';
import { changeShare, leaveProject, shareView, sharing } from '../sharing.js';
import { documentStore, editHistory, homeState, hosted } from '../state.js';
import { fail, navTo } from '../ui.js';

const accountControls = {
  // Signing in
  authView: () => localDesk.authView(),
  authMode: register => localDesk.authMode(register),
  demoView: () => demoView(),
  playDemo: () => playDemo(),
  startWishes: () => startWishes.map(wish => tr(wish)),
  signInFor: next => localDesk.wish(next),
  signIn: values => localDesk.signIn(values),
  googleEnabled: async () => !!(await localDesk.api("auth/providers")).google,
  googleSignIn: async () => (await localDesk.api("auth/google/start", "POST", {})).url,

  // Account
  accountName: () => hosted ? localDesk.profile().name : null,
  openAccount: () => localDesk.openAccount().catch(fail),
  accountView: () => localDesk.accountView(),
  accountLanguage() {
    toggleLanguage();
    localDesk.openAccount().catch(fail);
  },
  renameUser: name => localDesk.renameUser(name),
  endSessions: () => localDesk.endSessions(),
  changePassword: (old, password) => localDesk.changePassword(old, password),
  deleteAccount: (email, password) => localDesk.deleteAccount(email, password),
  exportEverything: progress => exportEverything(progress),
  logout: () => localDesk.logout().catch(fail),
  rescueProject: (id, discard) => localDesk.rescue(id, discard),
  creditsView: () => localDesk.credits(),
  storageView: () => localDesk.storage(),
  analyzeArrangement: () => localDesk.analyze().catch(fail),

  // Projects
  homeView: () => homeView(),
  searchProjects: value => searchProjects(value),
  sortProjects: value => sortProjects(value),
  switchProjectView: () => switchProjectView(),
  showSection: section => showSection(section).catch(fail),
  refreshProjects: () => localDesk.refresh().catch(fail),
  projectAction: (id, action) => projectAction(id, action).catch(fail),
  trashAction: (id, purge) => trashAction(id, purge).catch(fail),
  renamingName: () => homeState.renaming.name,
  saveProjectName: name => saveProjectName(name).catch(fail),
  newProject: async () => startProject(blankProject())?.catch(fail),
  tellProducer: () => tellProducer().catch(fail),
  showTemplates: () => showTemplates(),
  templatesView: () => templatesView(),
  playTemplate: id => playTemplate(id).catch(fail),
  useTemplate: async id => useTemplate(id)?.catch(fail),
  returnToEditor: () => navTo("studio"),
  openStems: () => openStems(),
  importFiles: () => $('files').click(),

  // Access to a project
  openShare: id => sharing(id).catch(fail),
  shareDialog: () => shareView(),
  changeShare: (op, email, role) => changeShare(op, email, role),
  leaveProject: id => leaveProject(id).catch(fail),
  copyOpenProject: () => localDesk.copyProject(localDesk.active().id).catch(fail),

  // The project in the editor
  projectHistory: () => ({ name: documentStore.project.name, log: documentStore.project.log.join("\n"), labels: editHistory.past.map(h => h.label) }),
  saveProject() {
    save();
    localDesk.flush().catch(fail);
  },
  snapshot: () => snapshot(),
  duplicate: () => duplicate(),
  restoreHistory: index => recall(index),
};

export { accountControls };
