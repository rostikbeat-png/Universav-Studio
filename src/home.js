import { refreshProject } from './workspace.js';
import { localDesk } from './account.js';
import { archiveCodec } from './archive.js';
import { playing, previewPart, releaseSounds, stop } from './audio.js';
import { stopSound } from './desk.js';
import { timerLabel } from './desktop.js';
import { locale, tr } from './i18n.js';
import { changeRow, download, offlineFailures, projectFile, projectRows, storageText, switchTo, syncOffline } from './io.js';
import { $, blankProject, copy, uid } from './music.js';
import { bars, keys } from './offline-core.ts';
import { producerHistory } from './producer-history.js';
import { documentStore, homeState, hosted, sessionState } from './state.js';
import { fail, modal, notify } from './ui.js';
import { drafts, newDrafts } from './templates.js';

// The home page: projects, projects shared with the user, trash. web/islands/HomePage.tsx draws it.
const lifetime = 30 * 86400000;

function homeMasthead() {
  return '<header class="homeHeader hm-bar"><studio-home-bar style="display:contents"></studio-home-bar></header>';
}
function projectPanel() {
  const page = document.querySelector('#main > studio-home');
  if (page) return page.refresh();
  const main = $('main');
  main.innerHTML = '<studio-home style="display:contents"></studio-home>';
  main.scrollTop = homeState.scroll;
  main.onscroll = () => { homeState.scroll = main.scrollTop; };
}
const repaint = () => document.querySelector('studio-home')?.refresh();

function projectRowsNow() {
  return hosted ? localDesk.rows() : sessionState.projects.map(({ x, updated }) =>
    ({ x, id: x.id, name: x.name, bpm: x.bpm, bars: bars(x), tracks: x.tracks.length, updated }));
}
const rowOf = id => projectRowsNow().find(row => row.id === id);

// The kind of each of the first 20 tracks, and which of 128 equal parts of the song have its notes. The server sends the same.
function lanes(x) {
  const length = bars(x);
  return x.tracks.slice(0, 20).map(t => {
    const bits = new Uint8Array(128);
    for (const n of t.notes) bits.fill(1, Math.floor(n.s * 8 / length), Math.ceil((n.s + n.d) * 8 / length));
    return [t.kind, bits.join('')];
  });
}
function facts(x, total, bpm) {
  return {
    key: x ? keys[x.key] + (x.mode === 'minor' ? ' min' : ' maj') : '', meter: '4/4',
    bpm: +bpm.toFixed(2), duration: timerLabel(total * 240 / bpm),
  };
}
const when = time => new Date(time || 0).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
function projectCard(r) {
  return {
    id: r.id, name: r.name, tracks: r.tracks, updated: when(r.updated),
    lanes: r.preview?.lanes ?? (r.x ? lanes(r.x) : []),
    ...facts(r.x || r.preview, r.bars, r.bpm),
    current: documentStore.active && (hosted ? localDesk.active()?.id : documentStore.project.id) === r.id,
    unsaved: hosted ? localDesk.unsaved(r.id) : offlineFailures.has(r.id),
    shared: !!r.shared, role: r.shared ? r.role : 'owner', ownerName: r.ownerName ?? '', members: r.members ?? 0,
    playing: listening.id === r.id,
  };
}
function sorted(rows) {
  const { shelfSort: by } = homeState;
  return [...rows].sort((a, b) => by === 'name' ? a.name.localeCompare(b.name, locale()) : (b[by] || 0) - (a[by] || 0));
}
function homeView() {
  const all = projectRowsNow(), mine = all.filter(r => !r.shared), shared = all.filter(r => r.shared);
  const section = homeState.section === 'shared' && !hosted ? 'mine' : homeState.section;
  const term = homeState.search.trim().toLowerCase(), found = rows => rows.filter(r => r.name.toLowerCase().includes(term));
  const trash = (hosted ? homeState.bin : homeState.archived).map(r => ({ ...r, name: r.x?.name || r.name }));
  return {
    hosted, section, search: homeState.search, sort: homeState.shelfSort, compact: homeState.compactCards,
    mine: mine.length, shared: shared.length, hasEditor: documentStore.active,
    rows: section === 'trash' ? [] : sorted(found(section === 'shared' ? shared : mine)).map(projectCard),
    trash: found(trash).map(r => ({ id: r.id, name: r.name, removed: when(r.removed),
      expires: hosted ? new Date(r.removed + lifetime).toLocaleDateString(locale()) : '' })),
    trashState: hosted ? homeState.binState : 'ready',
    ...(hosted ? localDesk.homeNotices() : { listState: 'ready', pending: [] }),
    storage: hosted ? '' : storageText(),
  };
}
function searchProjects(value) { homeState.search = value; repaint(); }
function sortProjects(value) { homeState.shelfSort = value; repaint(); }
function switchProjectView() { homeState.compactCards = !homeState.compactCards; repaint(); }

async function showSection(section) {
  homeState.section = section;
  if (section !== 'trash' || !hosted) return repaint();
  homeState.binState = 'loading';
  repaint();
  try {
    homeState.bin = await localDesk.api('library/bin', 'POST', {});
    homeState.binState = 'ready';
  } catch (e) {
    homeState.binState = 'error';
    throw e;
  } finally { repaint(); }
}

// The card shows a stop button until the preview ends by itself or something else stops it.
const listening = { id: null, heard: false, since: 0, timer: 0 };
function stopListening() {
  if (listening.id === null) return;
  clearInterval(listening.timer);
  listening.id = null;
  stop();
  repaint();
  document.querySelector('studio-new-project')?.refresh();
}
function listen(id, start) {
  stopListening();
  stopSound();
  Object.assign(listening, { id, heard: false, since: Date.now(), timer: setInterval(() => {
    if (playing) listening.heard = true;
    else if (listening.heard || Date.now() - listening.since > 30000) stopListening();
  }, 250) });
  repaint();
  return start();
}
const opening = x => previewPart(x, 0, Math.min(64, bars(x) * 16));

async function projectAction(id, op, value) {
  const r = rowOf(id);
  if (!r) return;
  if (op === 'preview') {
    if (listening.id === id) return stopListening();
    try { return await listen(id, () => hosted ? localDesk.preview(id) : opening(r.x)); }
    catch (e) { stopListening(); throw e; }
  }
  stopListening();
  if (op === 'open') return hosted ? localDesk.open(id) : openListed(id);
  if (op === 'rename' && value === undefined) {
    homeState.renaming = { id, name: r.name };
    modal(tr('Назва проєкту'), '<studio-rename-project style="display:contents"></studio-rename-project>');
    return $('modal').querySelector('input').select();
  }
  if (op === 'trash' && !confirm((hosted ? tr('Перемістити в кошик на 30 днів? ') : tr('Перемістити в кошик? ')) + r.name)) return;
  if (hosted) {
    if (op === 'trash') return localDesk.trash(id);
    if (op === 'rename') return localDesk.rename(id, value);
    await localDesk.flush();
    if (op === 'json') return download(r.name + '.json', await localDesk.exportFile(id), 'application/json');
    await localDesk.copyProject(id);
    // The copy can be made in the dialog about access.
    if ($('modal').open) $('modal').close();
    return;
  }
  if (op === 'json') return download(r.name + '.json', projectFile(r.x), 'application/json');
  if (op === 'copy') {
    const x = copy(r.x);
    x.id = uid();
    x.name = x.name.slice(0, 130) + tr(' · копія');
    return switchTo(x);
  }
  if (op === 'rename') {
    await changeRow(id, row => ({ ...row, x: { ...row.x, name: value }, updated: Date.now() }));
    if (documentStore.project.id === id) documentStore.project.name = value;
  } else if (op === 'trash') {
    await changeRow(id, row => ({ ...row, removed: Date.now() }));
    if (documentStore.project.id === id) { documentStore.close(blankProject()); releaseSounds(); }
  }
  refreshProject();
}
async function saveProjectName(name) {
  const { id } = homeState.renaming, title = name.trim().slice(0, 140);
  if (!title) return;
  await projectAction(id, 'rename', title);
  $('modal').close();
}
function openListed(id) {
  const row = sessionState.projects.find(o => o.id === id);
  if (!row) return;
  sessionState.saveState = offlineFailures.has(id) ? 'Не збережено · експортуйте JSON' : 'Збережено';
  projectRows.opened(row);
  switchTo(copy(row.x), copy(row.history), false);
  // The list can be older than the database.
  syncOffline().catch(fail);
}
async function trashAction(id, purge) {
  const r = (hosted ? homeState.bin : homeState.archived).find(o => o.id === id);
  if (!r || purge && !confirm(tr('Видалити назавжди? ') + (r.x?.name || r.name))) return;
  if (hosted) {
    await localDesk.api('library/' + (purge ? 'purge' : 'restore'), 'POST', { id });
    homeState.bin = homeState.bin.filter(o => o.id !== id);
    await localDesk.reloadRows();
  } else {
    if (purge) {
      if (!await projectRows.purge(id)) throw Error(tr('Проєкт уже відновлено в іншій вкладці.'));
      homeState.archived = homeState.archived.filter(o => o.id !== id);
    } else await changeRow(id, ({ removed, ...row }) => ({ ...row, updated: Date.now() }));
    refreshProject();
  }
  if (purge) producerHistory.forget(id);
  else notify(tr('Відновлено · ') + (r.x?.name || r.name));
}

// New projects
function unusedName(x) {
  const base = x.name, taken = new Set(projectRowsNow().map(r => r.name.toLowerCase()));
  for (let n = 2; taken.has(x.name.toLowerCase()); n++) x.name = base + ' ' + n;
  return x;
}
function startProject(x) {
  stopListening();
  unusedName(x);
  if (hosted) return localDesk.newProject(x);
  switchTo(x);
}
function showTemplates() {
  newDrafts();
  modal(tr('Новий проєкт'), '<studio-new-project style="display:contents"></studio-new-project>');
}
function templatesView() {
  return drafts.map(({ id, title, style, x }) => ({
    id, title: tr(title), generated: style !== undefined, lanes: lanes(x), sections: x.sections.map(z => ({ start: z.start, bars: z.bars })),
    bars: bars(x), ...facts(x, bars(x), x.bpm), playing: listening.id === id,
  }));
}
function playTemplate(id) {
  if (listening.id === id) return stopListening();
  listen(id, () => opening(drafts.find(d => d.id === id).x));
  document.querySelector('studio-new-project')?.refresh();
}
function useTemplate(id) {
  const x = id === 'blank' ? blankProject() : drafts.find(d => d.id === id).x;
  $('modal').close();
  return startProject(x);
}

// One ZIP with every project of the user. Each file inside can be imported again.
async function exportEverything(progress) {
  const files = {}, taken = new Set();
  const add = (name, text) => {
    const base = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim().slice(0, 100) || 'project';
    let file = base;
    for (let n = 2; taken.has(file.toLowerCase()); n++) file = base + ' ' + n;
    taken.add(file.toLowerCase());
    // Audio inside a project is text already. Packing hundreds of megabytes would freeze the page.
    files[file + '.json'] = [new TextEncoder().encode(text), { level: text.length > 4e6 ? 0 : 6 }];
  };
  if (hosted) await localDesk.flush();
  const rows = projectRowsNow().filter(r => !r.shared);
  for (const [done, r] of rows.entries()) {
    progress(done, rows.length);
    add(r.name, hosted ? await localDesk.exportFile(r.id, true) : projectFile(r.x));
  }
  if (hosted) {
    const { name, email } = localDesk.profile();
    files['profile/profile.json'] = new TextEncoder().encode(JSON.stringify({ name, email, exported: new Date().toISOString(),
      sharedWithMe: projectRowsNow().filter(r => r.shared).map(r => ({ name: r.name, owner: r.ownerName, role: r.role })) }, null, 2));
  }
  progress(rows.length, rows.length);
  download('Universal-Studio-' + new Date().toISOString().slice(0, 10) + '.zip', archiveCodec.zipSync(files), 'application/zip');
  return rows.length;
}

export { exportEverything, homeMasthead, homeView, openListed, playTemplate, projectAction, projectCard, projectPanel,
  saveProjectName, searchProjects, showSection, showTemplates, sortProjects, startProject, stopListening,
  switchProjectView, templatesView, trashAction, unusedName, useTemplate };
