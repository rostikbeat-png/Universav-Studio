import { localDesk } from '../account.js';
import { previewPart } from '../audio.js';
import { clearLane, cloneTrack, dialogTrack, setTrackName } from '../desktop.js';
import { addSection, addTrack, clipboardNotes, copyFragment, moveSection, newTrack, pasteFragment,
  repeatSection } from '../editor.js';
import { locale, tr } from '../i18n.js';
import { commit, recall, saveNotice, showSaveNotice } from '../io.js';
import { $, bank, credit, instruments, sectionLabel, sectionNames } from '../music.js';
import { bars, secAt } from '../offline-core.ts';
import { dialogSound, tagAsset } from '../panels.js';
import { limits, veena } from '../producer.js';
import { activateRange, binAction, binRows, customCycle, renderVst, shareMembers, sharing, vstDialog,
  vstPanel } from '../session.js';
import { documentStore, editorNavigation, hosted } from '../state.js';
import { copyPrompt, fail, flip } from '../ui.js';

const dialogsControls = {
  addTrack: () => addTrack(),
  trackDialog() {
    const { name, lock } = documentStore.project.tracks[dialogTrack];
    return { index:dialogTrack, name, locked:!!lock, removable:dialogTrack >= 7 };
  },
  setTrackName: (index, name) => setTrackName(index, name),
  cloneTrack: index => cloneTrack(index),
  lockTrack(index) { $("modal").close(); flip(index, 'lock'); },
  trackVst: index => vstPanel(index),
  shareDialog: () => ({ hosted, members:shareMembers }),
  shareWith: (action, email) => sharing(action, email).catch(fail),
  vstDialog: () => vstDialog(),
  renderVst: (plugin, kind) => renderVst(plugin, kind).catch(fail),
  arrangementReport: () => localDesk.report(),
  saveNotice: () => saveNotice,
  closeSaveNotice: () => showSaveNotice(null),
  clearTrack: (index, remove) => clearLane(index, remove),
  instruments: () => instruments,
  newTrack: (instrument, name) => newTrack(instrument, name),
  sectionsDialog: () => ({
    rows:documentStore.project.sections.map(z => ({
      bars:(z.start + 1) + '–' + (z.start + z.bars), title:z.title || '', kind:z.plain ? 'plain' : z.id,
    })),
    kinds:{ plain:tr("Аранжування"), ...sectionNames },
  }),
  moveSection: index => moveSection(index),
  repeatSection: index => repeatSection(index),
  addSection: () => addSection(),
  fragmentDialog() {
    const z = secAt(documentStore.project, editorNavigation.bar);
    return {
      ranges:{ bar:tr("Такт ") + (editorNavigation.bar + 1), section:sectionLabel(z) + " · " + (z.start + 1) + "–" + (z.start + z.bars) },
      range:editorNavigation.scope === "bar" ? "bar" : "section",
      clipboard:clipboardNotes ? { name:clipboardNotes.name, bars:clipboardNotes.d / 16 } : null,
    };
  },
  playFragment(range) {
    const [a, b] = limits(documentStore.project, range);
    $("modal").close();
    previewPart(documentStore.project, a, b);
  },
  copyFragment: (range, cut) => copyFragment(range, cut),
  pasteFragment: () => pasteFragment(),
  loopRange: () => ({ from:customCycle?.[0] ?? editorNavigation.bar + 1, to:customCycle?.[1] ?? Math.min(editorNavigation.bar + 4, bars(documentStore.project)), total:bars(documentStore.project) }),
  setLoopRange: (from, to) => activateRange(from, to),
  projectNotes: () => String(documentStore.project.memo || ''),
  saveNotes(text) {
    $("modal").close();
    if (text !== documentStore.project.memo) commit('Notes', () => documentStore.project.memo = text);
  },
  rewindTo(index) { $("modal").close(); recall(index); },
  binDialog: () => ({
    hosted,
    rows:binRows.map(r => ({ name:r.x?.name || r.name, date:new Date(r.removed).toLocaleDateString(locale()) })),
  }),
  binAction: (index, purge) => binAction(binRows[index], purge).catch(fail),
  soundDialog() {
    const e = bank[dialogSound];
    return { id:e.id, credit:credit(e), own:e.id.startsWith("u") ? { tags:e.tags, note:e.n, bpm:e.bpm } : null };
  },
  tagSound: (id, tags, root, speed) => tagAsset(id, tags, root, speed).catch(fail),
  textBrief: () => veena(),
  copyBrief: area => copyPrompt(area),
};

export { dialogsControls };
