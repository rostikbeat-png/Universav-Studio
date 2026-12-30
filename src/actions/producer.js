import { refreshProject } from '../workspace.js';
import { previewPart, stop } from '../audio.js';
import { coProducer } from '../coproducer.js';
import { drawProducer } from '../desktop.js';
import { current } from '../editor.js';
import { tr } from '../i18n.js';
import { commit, recall } from '../io.js';
import { ton } from '../music.js';
import { bars } from '../offline-core.ts';
import { producerBeat } from '../producer-beat.js';
import { producerParts } from '../producer-parts.js';
import { producerSounds } from '../producer-sounds.js';
import { approve, ask, dimension, localProducerView } from '../producer.js';
import { timelineHistory } from '../session.js';
import { documentStore, editorNavigation, editorSelection, homeState, hosted, sessionState } from '../state.js';
import { fail, promptPanel } from '../ui.js';

const producerControls = {
  producerPanel: () => ({
    remote:coProducer.mixer() && !coProducer.local(), hosted, body:coProducer.body(),
    track:editorSelection.track + 1, name:current().name, bar:editorNavigation.bar + 1, bars:bars(documentStore.project), tone:ton(documentStore.project), bpm:documentStore.project.bpm,
  }),
  swapSides() { homeState.leftProducer = !homeState.leftProducer; refreshProject(); },
  openHistory: () => timelineHistory(),
  localProducer: () => localProducerView(),
  askProducer: text => ask(text),
  varyBeat: kind => dimension(kind),
  listenLocal: after => after ? previewPart(sessionState.proposal.x, sessionState.proposal.a, sessionState.proposal.b) : previewPart(documentStore.project, sessionState.proposal.a, sessionState.proposal.b),
  acceptLocal: () => approve().catch(fail),
  rejectLocal() { stop(); sessionState.proposal = null; drawProducer(); },
  undoReport() { recall(); sessionState.message = ""; drawProducer(); },
  hideReport() { sessionState.message = ""; drawProducer(); },
  setDna: (index, value) => commit(tr("ДНК"), () => documentStore.project.dna[index] = value, true),
  draftTask(value) { sessionState.draft = value; },
  producerScope(value) { editorNavigation.scope = value; sessionState.proposal = null; drawProducer(); },
  openBrief: () => promptPanel(),
  planView: () => coProducer.planView(),
  listenPlan: after => coProducer.listen(after),
  stopPlan: () => stop(),
  approvePlan: () => coProducer.approvePlan().catch(fail),
  rejectPlan: () => coProducer.rejectPlan(),
  openCreated: () => coProducer.openCreated(),
  beatView: () => producerBeat.view(),
  startBeat: data => producerBeat.start(data)?.catch(fail),
  listenBeat: (from, rules) => producerBeat.listen(from, rules),
  pauseBeat: () => producerBeat.pause(),
  continueBeat: () => producerBeat.go()?.catch(fail),
  rewriteBeat: step => producerBeat.again(step)?.catch(fail),
  fillBeat: () => producerBeat.fill(),
  saveBeat: () => producerBeat.save().catch(fail),
  rejectBeat: () => producerBeat.reject(),
  producerForm: () => coProducer.producerForm(),
  editBrief: (field, value) => coProducer.editBrief(field, value),
  requestPlan: data => coProducer.request(data).catch(fail),
  arrangementRules: () => coProducer.select(""),
  toolsView: () => coProducer.toolsView(),
  chooseTool: id => coProducer.chooseStudio(id),
  editTool: (id, value) => coProducer.editTool(id, value),
  requestTool: data => coProducer.studioRequest(data).catch(fail),
  applyTool: () => coProducer.studioApply().catch(fail),
  rejectTool: () => coProducer.rejectTool(),
  engineView: command => coProducer.engineView(command),
  finderView: () => producerSounds.actions.finderView(),
  draftSound: text => producerSounds.actions.draftSound(text),
  findSounds: text => producerSounds.actions.findSounds(text),
  hearFound: id => producerSounds.actions.hearFound(id),
  addFound: (id, keys) => producerSounds.actions.addFound(id, keys),
  searchOnlineFound: () => producerSounds.actions.searchOnlineFound(),
  clipView: () => producerSounds.actions.clipView(),
  chooseClip: value => producerSounds.actions.chooseClip(value),
  chooseInstrument: key => producerSounds.actions.chooseInstrument(key),
  prepareInstrument: () => producerSounds.actions.prepareInstrument(),
  hearInstrument: () => producerSounds.actions.hearInstrument(),
  applyInstrument: () => producerSounds.actions.applyInstrument(),
  rejectInstrument: () => producerSounds.actions.rejectInstrument(),
  sliceClip: () => producerSounds.actions.sliceClip(),
  levelsView: () => producerSounds.actions.levelsView(),
  measureLevels: scope => producerSounds.actions.measureLevels(scope),
  producerTask: creation => coProducer.setTask(creation),
  producerTools: () => coProducer.showStudio(),
  producerParts: () => coProducer.showParts(),
  partsView: () => producerParts.view(),
  editPart: (field, value) => producerParts.edit(field, value),
  partPlace: (from, to) => producerParts.setPlace(from, to),
  partEngine: id => producerParts.chooseEngine(id),
  requestParts: data => producerParts.request(data).catch(fail),
  listenPart: index => producerParts.listen(index),
  choosePart: index => producerParts.choose(index).catch(fail),
  rejectParts: () => producerParts.reject(),
  nextPart: () => producerParts.next(),
  songStep: action => producerParts.songStep(action),
  talkPlace: id => coProducer.talkPlace(id),
  forgetTalk: () => coProducer.forgetTalk(),
  takeStep: id => coProducer.takeStep(id),
  producerModel: model => coProducer.selectModel(model),
  commandEngine: model => coProducer.chooseStudioEngine(model),
};

export { producerControls };
