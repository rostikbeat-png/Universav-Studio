import { referencePanel } from './analysis.js';
import { browserVisible, paintBrowser, resizeSide, soundPlace, soundStock, toggleBrowser } from './desk.js';
import { arrange, compact, drawProducer, layoutPanels, refreshTimeline, transport, transportUI, updateUndo } from './desktop.js';
import { language, tr } from './i18n.js';
import { paintSaveNotice } from './io.js';
import { $ } from './music.js';
import { homeMasthead, library, projectPanel } from './panels.js';
import { autoScroll, editor, noteH, rollA, rollB } from './roll.js';
import { browserState, documentStore, editorNavigation, homeState, viewport } from './state.js';
import { producerToggle, revealBar, side } from './ui.js';
import { notifyViews } from './view-store.js';

let studioFrame = '';
let previousRollHeight = 0;

// Only navigation and structural changes mount a shell. Normal edits never construct HTML for it.
function mountShell(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  $('app').replaceChildren(template.content);
}

function showProjects() {
  editorNavigation.tab = 'projects';
  const key = 'projects|' + language;
  const header = studioFrame === key && document.querySelector('#app studio-home-bar');
  if (header) header.refresh();
  else mountShell(homeMasthead() + '<main class="homePage page" id="main"></main>');
  studioFrame = key;
  projectPanel();
  notifyViews();
}

function mountEditor(inStudio, left, modalSide) {
  const frame = `<div class="workspace ${homeState.leftProducer ? 'flip' : ''} ${side && inStudio ? '' : 'hidden'}">
    ${left ? '<div id="browser"></div><div class="grip leftGrip"></div>' : ''}
    <main class="${inStudio ? 'desk' : 'page'}" id="main"></main>
    ${modalSide || (compact() && left) ? `<button class="shade" aria-label="${tr('Закрити панель')}"></button>` : ''}
    ${inStudio && side ? '<div class="grip"></div>' : ''}
    <aside id="aside" class="${modalSide ? 'open' : ''}"></aside></div>`;
  mountShell('<div class="frame"><studio-rail></studio-rail><button class="menuShade" tabindex="-1" aria-hidden="true"></button><div class="stage">' +
    transport() + frame + (inStudio ? '<studio-producer-prompt></studio-producer-prompt>' : '') + '</div></div>');
  $('app').querySelector('.menuShade').onclick = () => $('app').querySelector('.frame').classList.remove('menuOpen');
  for (const grip of $('app').querySelectorAll('.workspace > .grip')) {
    grip.onpointerdown = event => resizeSide(event, grip.classList.contains('leftGrip'));
  }
  const shade = $('app').querySelector('.workspace > .shade');
  if (shade) shade.onclick = modalSide ? producerToggle : toggleBrowser;
}

function refreshControls() {
  document.querySelector('#app studio-transport').refresh();
  document.querySelector('#app studio-rail').refresh();
}

function readScroll() {
  const roll = $('roll'), arr = $('arr');
  return {
    fingerprint: roll?.dataset.fingerprint, rowHeight: noteH,
    top: roll?.scrollTop, left: roll?.scrollLeft ?? 0,
    x: arr?.scrollLeft ?? 0, y: arr?.scrollTop ?? 0,
    sounds: $('sounds')?.scrollTop ?? 0, talk: $('talk')?.scrollTop ?? 0,
    mix: $('mix') ? $('body').scrollLeft : 0,
  };
}

function restoreScroll(old) {
  const arr = $('arr'), roll = $('roll');
  arr.scrollLeft = old.x;
  arr.scrollTop = old.y;
  if (viewport.scrollToBar) {
    revealBar();
    viewport.scrollToBar = false;
  }
  if (roll) {
    const height = roll.clientHeight;
    if (old.fingerprint === roll.dataset.fingerprint) {
      // Preserve the pitch at the center when the pane or note rows change size.
      roll.scrollTop = previousRollHeight && height && old.top != null
        ? (old.top + (previousRollHeight - 24) / 2) * noteH / old.rowHeight - (height - 24) / 2
        : autoScroll();
      roll.scrollLeft = old.left;
    } else {
      roll.scrollTop = autoScroll();
      roll.scrollLeft = (editorNavigation.bar * 16 - rollA) / (rollB - rollA) * $('field').clientWidth;
    }
  }
  previousRollHeight = roll?.clientHeight ?? 0;
  if ($('mix')) $('body').scrollLeft = old.mix;
}

function updateTracks(timeline, old) {
  if (timeline) refreshTimeline(timeline);
  else arrange();
  editor();
  restoreScroll(old);
  transportUI();
  notifyViews();
}

function updateSounds(old, checkStock) {
  const browser = $('browser');
  if (!browser) return;
  if (checkStock && browser.dataset.stock !== soundStock()) {
    paintBrowser();
    $('sounds').scrollTop = old.sounds;
  } else {
    browser.querySelector('.destination').textContent = soundPlace();
  }
}

function finishInput() {
  // Commit an unfinished field before taking a snapshot or replacing its owner.
  if (document.activeElement?.closest('#app')) document.activeElement.blur();
}

// Zoom, note selection and a canceled drag have no effect on either side panel.
export function refreshViewport() {
  finishInput();
  const timeline = document.querySelector('#main > studio-timeline');
  if (!timeline || !$('arr')) return refreshProject();
  const old = readScroll();
  refreshControls();
  layoutPanels();
  updateTracks(timeline, old);
}

// A new target invalidates the producer's previous consent, but preserves the sound list.
export function refreshSelection() {
  finishInput();
  const timeline = document.querySelector('#main > studio-timeline');
  if (!timeline || !$('arr')) return refreshProject();
  const old = readScroll();
  refreshControls();
  layoutPanels();
  drawProducer();
  updateSounds(old, false);
  updateTracks(timeline, old);
  if ($('talk')) $('talk').scrollTop = old.talk;
}

export function refreshProject() {
  paintSaveNotice();
  if (!documentStore.active || editorNavigation.tab === 'projects') return showProjects();
  finishInput();
  if (!['studio', 'library', 'reference'].includes(editorNavigation.tab)) editorNavigation.tab = 'studio';
  const inStudio = editorNavigation.tab === 'studio';
  const left = inStudio && (compact() ? browserState.drawer : browserVisible);
  const modalSide = viewport.mobileOpen && compact();
  const old = readScroll();
  const key = [editorNavigation.tab, documentStore.project.id, language, left, side, homeState.leftProducer, modalSide, compact()].join('|');
  const controls = studioFrame === key && document.querySelector('#app studio-transport');
  const timeline = controls && inStudio && $('arr') && document.querySelector('#main > studio-timeline');
  if (controls && (inStudio ? timeline : $('main'))) refreshControls();
  else mountEditor(inStudio, left, modalSide);
  studioFrame = key;
  updateUndo();
  layoutPanels();
  drawProducer();
  if (inStudio) {
    if (left) updateSounds(old, true);
    updateTracks(timeline, old);
  } else {
    if (editorNavigation.tab === 'library') library();
    else referencePanel();
    transportUI();
    notifyViews();
  }
  if ($('talk')) $('talk').scrollTop = old.talk;
}
