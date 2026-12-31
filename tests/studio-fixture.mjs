// Instrument a disposable copy of the exact offline bundle. Production has no test globals.
// Named accessors let Chrome scenarios substitute a device, hold a write or inspect undo state.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const bindings = `
english language locale labels toggleLanguage $ copy clamp num uid seed range mode ton
PACK bank pool soundName source credit styleNames sectionNames schemeNames icons waveforms
instruments kit fxnames fx limiter track palette soundProfiles trapZone applyTrapSound
compose projectBase blankProject create idsOf credits ac live previewNode playing clock
token decoded cache processed hz context bytes b64 decode clipBuf prepare warm preview graph voice schedule
stop play previewPart bounceRange bounce download readMidi offlineWrites saveNotice offlineFailures
request store put projectRows init save listRow refreshIdentity changeRow showSaveNotice
syncOffline storageAsked checkStorage status closeProject switchTo commit recall projectData projectFile
fromJSON midiProject addAsset importFiles rec stream latency record place limits
veena variant paths icon fail modal side navTo producerToggle tempo
goBar flip focusTrack promptPanel current addTrack newTrack editSections audition noteClick
adjust channel fxMove fxPreset fxPanel hookIdea clipEdit pads clipboardNotes clipTools
library results info homeMasthead snapshot openProject duplicate exportsPanel exportFiles checkMix
toggleBrowser stopSound midiRegions studioFrame two updateUndo rename helpPanel
transport refreshProject setPanel splitter fitTimeline zoomTime transportUI setCycle
livePlay heardAt toggleLoop cycleRange trackOptions arrange drawProducer rollA rollB resetPick selection
editor pickOnly quantize editPick commitNotes showMixer measure audioTools mastering mixMaster limiterCompare
producerActions coProducer freeEngines producerBeat producerChat producerConsent producerHistory producerParts producerSounds producerTalk onlineSource onlineImporting onlineStates
onlinePreview onlineState setSoundMode selectOnlineSource searchOnlineSounds previewOnlineSound
importOnlineSound layerMenu homeState homeView projectCard projectAction trashAction showSection showTemplates
useTemplate exportEverything changeShare customCycle journal sharing cycleDialog activateRange clipAction timelineHistory vstPanel localDesk
layoutState hosted editorSelection editorNavigation editHistory documentStore pref validMasterProcessing bars unit
projectSecs secAt copySectionToEnd createEditHistory createDocumentStore createProjectRows
createEditorSelection createEditorNavigation midi prepareProjectImport finishProjectImport
pitch scale sections mid nearest grooves progress transpose createProjectCommands projectChanges
partRoles beatTone similarity audioWav analyzeMix bandLevels createLimiter separateSignal
`.trim().split(/\s+/);
const state = {
  editorNavigation: 'tab pane bar scope panelState',
  playbackState: 'loop metro cursor countIn noteGrid',
  sessionState: 'projects saveState recalled armedTrack',
  viewport: 'mobileOpen zoom scrollToBar',
  editorSettings: 'velocity duration masterEdit slices sliceOrder',
  libraryFilters: 'loopMood cat query filterKey filterTempo favOnly page',
  browserState: 'drawer soundFilter soundGroup soundPage',
  layoutState: 'split loopMode autoFollow peakHold',
  gridSettings: 'snap spanBars',
  soundSource: 'soundMode',
  homeState: 'archived shelfSort compactCards leftProducer clipMode',
};
const names = new Map(bindings.map(name => [name, name]));
for (const [object, fields] of Object.entries(state)) {
  for (const field of fields.split(' ')) names.set(field, object + '.' + field);
}
const expose = [...names].map(([key, target]) =>
  `${key}: { configurable:true, get:()=>${target}, set:value=>{ ${target}=value } }`).join(',\n');

export function instrument(html, start = true) {
  const marker = 'startStudio();';
  if (html.split(marker).length !== 2) throw Error('Expected one studio entry point');
  return html.replace(marker, () => `
    Object.defineProperties(globalThis, {
      p: { get:()=>documentStore.project },
      studio: { value:studio },
      fflate: { value:archiveCodec },
      tr: { value:studio.tr },
      ${expose}
    });
    ${start ? marker : ''}
  `);
}

export function testPage() {
  // The Ukrainian interface is switched off in the studio but stays checked, so that it can come back.
  return instrument(readFileSync(new URL('../dist/Studio.html', import.meta.url), 'utf8')
    .replace('<html lang="en">', '<html lang="uk" data-ukrainian>'));
}

export function testFile(dir) {
  const file = join(dir, 'Studio.html');
  writeFileSync(file, testPage());
  return file;
}
