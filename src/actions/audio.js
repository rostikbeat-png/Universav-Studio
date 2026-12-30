import { refreshSelection } from '../workspace.js';
import { analyzeFile } from '../analysis.js';
import { dbText } from '../desktop.js';
import { adjust } from '../editor.js';
import { tr } from '../i18n.js';
import { commit, download, projectFile } from '../io.js';
import { mastering } from '../mastering.js';
import { credits, ton } from '../music.js';
import { midi, transpose } from '../offline-core.ts';
import { renderFile, stems } from '../panels.js';
import { resetPick } from '../roll.js';
import { documentStore, editorNavigation, editorSelection, editorSettings } from '../state.js';
import { fail, flip, icon } from '../ui.js';

const iconTemplates = new Map();

const audioControls = {
  analyzeFile: input => analyzeFile(input).catch(fail),
  tonality: result => ton(result),
  applyReference(result) {
    commit(tr("Референс"), () => {
      documentStore.project.bpm = result.bpm;
      transpose(documentStore.project, result.key, result.mode);
    });
  },
  adjust: (index, field, value) => adjust(index, field, value),
  flip: (index, field) => flip(index, field),
  decibels: value => dbText(value),
  mastering: () => mastering.open(),
  masteringControls: () => mastering.controls(),
  masterTarget: target => mastering.setTarget(target),
  masterEngine: engine => mastering.setEngine(engine),
  runMastering: () => mastering.run().catch(fail),
  cancelMastering() { mastering.cancel(); mastering.paint(); },
  toggleMastering: () => mastering.toggle(),
  masteringReport: () => mastering.report(),
  refineMastering: tone => mastering.refine(tone).catch(fail),
  auditionMastering: after => mastering.audition(after),
  stopMastering: () => mastering.stop(),
  applyMastering: tone => mastering.apply(tone),
  effects(index) {
    editorSettings.masterEdit = index < 0;
    if (!editorSettings.masterEdit) {
      editorSelection.track = index;
      resetPick();
    }
    editorNavigation.pane = 'fx';
    refreshSelection();
  },
  mountIcon(element, name, size) {
    size ??= name === 'mix' ? 16 : 18;
    const key = name + ' ' + size;
    let template = iconTemplates.get(key);
    if (!template) {
      template = document.createElement('template');
      template.innerHTML = icon(name, size);
      iconTemplates.set(key, template);
    }
    element.replaceChildren(template.content.cloneNode(true));
  },
  renderFile: (index, test) => renderFile(index, test).catch(fail),
  stems: () => stems().catch(fail),
  midi(index = -1) {
    const project=documentStore.project;
    const name = index < 0 ? project.name : project.tracks[index].name;
    download(name + ".mid", midi(project, index), "audio/midi");
  },
  projectFile: () => download(documentStore.project.name + ".json", projectFile(documentStore.project), "application/json"),
  credits: () => credits(documentStore.project),
  saveCredits: () => download("Credits.txt", credits(documentStore.project), "text/plain"),
};

export { audioControls };
