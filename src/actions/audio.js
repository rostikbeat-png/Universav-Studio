import { refreshSelection } from '../workspace.js';
import { analyzeFile, matchTone } from '../analysis.js';
import { live, playing } from '../audio.js';
import { dbText, resumeRange } from '../desktop.js';
import { adjust } from '../editor.js';
import { tr } from '../i18n.js';
import { commit, download, projectFile } from '../io.js';
import { mastering } from '../mastering.js';
import { credits, fxnames, ton } from '../music.js';
import { amountRange, bars, cleanCurve, curveLimits, filterHz, midi, restAmount, transpose } from '../offline-core.ts';
import { renderFile, stems } from '../panels.js';
import { resetPick } from '../roll.js';
import { documentStore, editorNavigation, editorSelection, editorSettings, gridSettings } from '../state.js';
import { fail, flip, icon, modal, notify } from '../ui.js';

const iconTemplates = new Map();

// A control that a curve can move: the volume or pan of a track or the master, or the amount of a rack effect.
function curveTarget(track, param) {
  const project = documentStore.project, strip = track < 0 ? project.master : project.tracks[track];
  if (!strip) return null;
  if (param === 'vol' || param === 'pan') {
    const [min, max] = curveLimits[param];
    return {
      strip, min, max, id:param, rest:param === 'vol' ? 1 : strip.pan ?? 0,
      name:param === 'vol' ? tr("Гучність") : tr("Панорама"), points:strip.curves?.[param],
      set(points) {
        const curves = { ...strip.curves };
        if (points) curves[param] = points; else delete curves[param];
        if (Object.keys(curves).length) strip.curves = curves; else delete strip.curves;
      },
    };
  }
  const index = +param.slice(3), effect = strip.rack[index];
  if (!effect) return null;
  const [min, max] = effect.id === 'limit' ? [.5, 1] : amountRange(effect.id), same = strip.rack.filter(f => f.id === effect.id);
  return {
    strip, min, max, id:effect.id, rest:restAmount(effect), points:effect.curve,
    name:fxnames[effect.id] + (same.length > 1 ? ' ' + (same.indexOf(effect) + 1) : ''),
    set(points) { if (points) effect.curve = points; else delete effect.curve; },
  };
}
const laneNames = track => track < 0 ? tr("Майстер") : documentStore.project.tracks[track].name;
const noPoints = [];
let curveDialog = { track:-1, param:'vol' };

const audioControls = {
  automationView(track, param) {
    const target = curveTarget(track, param);
    if (!target) return null;
    const { min, max, rest, name, points, strip } = target;
    return { min, max, rest, name, points:points ?? noPoints, owner:laneNames(track), locked:!!strip.lock,
      total:bars(documentStore.project) * 16, snap:gridSettings.snap, cursor:editorNavigation.bar * 16 };
  },
  automationParams(track) {
    const strip = track < 0 ? documentStore.project.master : documentStore.project.tracks[track];
    if (!strip) return [];
    return ['vol', 'pan', ...strip.rack.map((_, i) => 'fx:' + i)].map(param => {
      const { name, points } = curveTarget(track, param);
      return { param, name, used:!!points?.length };
    });
  },
  automationText(track, param, value) {
    const id = curveTarget(track, param)?.id, percent = Math.round(value * 100) + '%';
    if (id === 'vol' || id === 'util') return (value > 1.0005 ? '+' : '') + dbText(value);
    if (id === 'pan') return Math.abs(value) < .005 ? tr("центр") : Math.round(Math.abs(value) * 100) + '% ' + (value < 0 ? tr("ліворуч") : tr("праворуч"));
    if (id === 'eq') return (value > 0 ? '+' : '') + value.toFixed(1) + ' dB';
    if (id === 'limit') return dbText(value);
    if (id === 'filter' || id === 'lowpass' || id === 'highpass') {
      const hz = filterHz(value);
      return hz < 1000 ? Math.round(hz) + ' Hz' : (hz / 1000).toFixed(1) + ' kHz';
    }
    return percent;
  },
  setAutomation(track, param, list) {
    const target = curveTarget(track, param);
    if (!target) return;
    if (target.strip.lock) return notify(tr("Доріжку заблоковано"));
    const points = cleanCurve(list, target.min, target.max);
    // Playback reads moved points by itself. The first or the last point changes the signal path.
    const moved = !!points === !!target.points?.length, run = playing && live?.x === documentStore.project && !moved;
    commit(tr("Автоматизація") + " · " + target.name, () => curveTarget(track, param).set(points), moved);
    if (run) resumeRange();
  },
  openAutomation(track, param = 'vol') {
    if (!curveTarget(track, param)) return;
    curveDialog = { track, param };
    modal(tr("Автоматизація") + " · " + laneNames(track), '<studio-automation style="display:contents"></studio-automation>');
  },
  automationDialog: () => curveDialog,
  chooseAutomation(param) {
    curveDialog = { ...curveDialog, param };
    document.querySelector('studio-automation')?.refresh();
  },
  analyzeFile: input => analyzeFile(input).catch(fail),
  tonality: result => ton(result),
  applyReference(result) {
    commit(tr("Референс"), () => {
      documentStore.project.bpm = result.bpm;
      transpose(documentStore.project, result.key, result.mode);
    });
  },
  matchReference: result => matchTone(result).catch(fail),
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
