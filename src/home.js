import { refreshProject } from './workspace.js';
import { localDesk } from './account.js';
import { archiveCodec } from './archive.js';
import { previewPart, releaseSounds, stop } from './audio.js';
import { stopSound } from './desk.js';
import { timerLabel } from './desktop.js';
import { locale, tr } from './i18n.js';
import { changeRow, download, offlineFailures, projectFile, projectRows, storageText, switchTo, syncOffline } from './io.js';
import { $, blankProject, copy, sectionNames, uid } from './music.js';
import { bars, keys } from './offline-core.ts';
import { producerChat } from './producer-chat.js';
import { producerHistory } from './producer-history.js';
import { documentStore, homeState, hosted, sessionState } from './state.js';
import { fail, modal, notify, producerToggle } from './ui.js';
import { demoBeat, demoPart, drafts, newDrafts, startWishes } from './templates.js';
import { heardOption, tryOn } from './trial.js';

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
    playing: playingCard(r.id), heard: heardOption(shelf) === r.id,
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
    // The first visit: a real beat stands on the door that leads to the templates.
    sample: section === 'mine' && !mine.length && !term ? lanes(demo ??= demoBeat()) : null,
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

// A card of a project or a template plays the first bars of its song, and a line runs over its picture. The card shows a
// stop button from the first click, while the song is still on its way, until the sound ends or something else stops it.
const shelf = {};
let wanted = null;
const playingCard = id => wanted === id || heardOption(shelf) === id;
function want(id) {
  wanted = id;
  repaint();
  document.querySelector('studio-new-project')?.refresh();
}
function stopListening() {
  if (wanted !== null) want(null);
  if (heardOption(shelf) !== -1) stop();
}
async function listen(id, load) {
  if (playingCard(id)) return stopListening();
  stopListening();
  stopSound();
  want(id);
  try {
    const x = await load();
    // Another card, or the same one again, was pressed while the song was loading.
    if (wanted !== id) return;
    const length = bars(x);
    previewPart(x, 0, Math.min(64, length * 16));
    wanted = null;
    tryOn({ x, options: shelf, index: id, track: -1, start: 0, phrase: length, other: true });
  } catch (e) {
    if (wanted === id) want(null);
    throw e;
  }
}

// The beat of the start page. It is heard and drawn from the same notes.
let demo;
function demoView() {
  demo ??= demoBeat();
  const [first, end] = demoPart, start = first * 16, { bpm } = demo, inside = s => s >= start && s < end * 16;
  return {
    name: tr('Нічний ескіз'), bpm, key: facts(demo, 1, bpm).key, start, playing: heardOption(demo) === 0,
    sections: demo.sections.filter(z => z.start < end && z.start + z.bars > first).map(z => {
      const from = Math.max(first, z.start), to = Math.min(end, z.start + z.bars);
      return { name: sectionNames[z.id], start: (from - first) * 16, steps: (to - from) * 16 };
    }),
    lanes: demo.tracks.slice(0, 5).map(t => ({ kind: t.kind, drum: t.inst === 'drum',
      notes: t.notes.filter(({ s }) => inside(s)).map(({ s, n, d }) => ({ s: s - start, n, d })) })),
  };
}
function playDemo() {
  if (heardOption(demo) === 0) return stop();
  const [first, end] = demoPart;
  previewPart(demo, first * 16, end * 16);
  tryOn({ x: demo, options: demo, index: 0, track: -1, start: first, phrase: end - first });
}
// A wish of the start page by its number: "wish-2" in a link or kept during the sign-in. Never a text from an address.
const wishOf = name => startWishes[/^#?wish-([0-3])$/.exec(name ?? '')?.[1]];
// A new empty project with the producer beside it. On the server a model may read the wish, so the user sends it.
async function tellProducer(wish) {
  if ($('modal').open) $('modal').close();
  await startProject(blankProject());
  if (!$('aside')?.offsetWidth) producerToggle();
  if (wish && !hosted) return producerChat.send(tr(wish));
  if (wish) producerChat.prompt(tr(wish));
  $('chatInput')?.focus();
}
// A link of the start page opens the studio without an account at what the visitor chose there.
function arrive() {
  const { hash } = location, wish = wishOf(hash);
  if (hash !== '#beat' && !wish) return;
  history.replaceState(null, '', location.pathname);
  return wish ? tellProducer(wish) : startProject(demoBeat());
}

async function projectAction(id, op, value) {
  const r = rowOf(id);
  if (!r) return;
  if (op === 'preview') {
    return listen(id, () => hosted ? localDesk.song(id) : r.x);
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
    bars: bars(x), ...facts(x, bars(x), x.bpm), playing: playingCard(id), heard: heardOption(shelf) === id,
  }));
}
const playTemplate = id => listen(id, () => drafts.find(d => d.id === id).x);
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

export { arrive, demoView, exportEverything, homeMasthead, homeView, openListed, playDemo, playTemplate, projectAction, projectCard, projectPanel,
  saveProjectName, searchProjects, showSection, showTemplates, sortProjects, startProject, stopListening,
  switchProjectView, tellProducer, templatesView, trashAction, unusedName, useTemplate, wishOf };
