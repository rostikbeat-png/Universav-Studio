import { browserSounds, hearSound, insertSound, stopSound, toggleBrowser, useInstrument } from '../desk.js';
import { place } from '../io.js';
import { $, categories } from '../music.js';
import { keys } from '../offline-core.ts';
import { importOnlineSound, onlineState, onlineView, previewOnlineSound, quickOnlineSearch,
  searchOnlineSounds, selectOnlineSource, setSoundMode } from '../online.js';
import { assign, favorite, info, library, results, selectMood, soundResults } from '../panels.js';
import { resetPick } from '../roll.js';
import { browserState, editorSelection, editorSettings, libraryFilters, soundSource } from '../state.js';
import { fail, navTo } from '../ui.js';
import { notifyViews } from '../view-store.js';

const libraryControls = {
  openLibrary: () => navTo('library'),
  toggleBrowser: () => toggleBrowser(),
  browserSounds: () => browserSounds(),
  browseSounds(page, field, value) {
    if (field === 'search') browserState.soundFilter = value;
    if (field === 'group') browserState.soundGroup = value;
    browserState.soundPage = page;
    document.querySelector('studio-browser-sounds').refresh();
    $("sounds").scrollTop = 0;
  },
  useInstrument: key => useInstrument(key),
  insertSound: (id, keys) => insertSound(id, keys),
  soundMode: () => soundSource.soundMode,
  setSoundMode: mode => setSoundMode(mode),
  onlineView: () => onlineView(),
  selectSource: source => selectOnlineSource(source),
  onlineDraft(value) { onlineState().draft = value; },
  quickSearch: query => quickOnlineSearch(query),
  searchOnline: page => searchOnlineSounds(page ?? 1, page == null),
  previewOnline: index => previewOnlineSound(index),
  importOnline: (index, keys) => importOnlineSound(index, keys),
  soundResults: () => soundResults,
  soundPage: index => results(index),
  hearSound: id => hearSound(id).catch(fail),
  favorite: id => favorite(id),
  place: id => place(id).catch(fail),
  assign: id => assign(id),
  info: id => info(id),
  soundFilters: () => ({ query: libraryFilters.query, cat: libraryFilters.cat, filterKey: libraryFilters.filterKey, filterTempo: libraryFilters.filterTempo, favOnly: libraryFilters.favOnly, loopMood: libraryFilters.loopMood, categories: [...categories, "Власні"], keys }),
  filterSounds(field, value) {
    if (field === 'cat') {
      libraryFilters.cat = value;
      libraryFilters.loopMood = '';
      libraryFilters.page = 0;
      return library();
    }
    if (field === 'query') libraryFilters.query = value;
    if (field === 'filterKey') libraryFilters.filterKey = value;
    if (field === 'filterTempo') libraryFilters.filterTempo = value;
    results(0);
  },
  toggleFavorites() { libraryFilters.favOnly = !libraryFilters.favOnly; library(); },
  selectMood: index => selectMood(index ?? libraryFilters.loopMood),
  soundTarget(index) {
    editorSelection.track = index;
    resetPick();
    editorSelection.clip = 0;
    editorSettings.masterEdit = false;
    notifyViews();
  },
  stopSound: () => stopSound(),
};

export { libraryControls };
