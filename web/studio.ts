import { studio } from '../src/studio.js';
import type { TimelineActions } from './timeline';
import type { DialogActions } from './dialogs';
import type { AutomationActions } from './automation';
import type * as Editor from './editor';
import { useCallback, useRef, useSyncExternalStore } from 'react';

import type { ProducerActions, EngineSummary } from './producer';
import type { ProducerSoundActions } from './producer-sounds';
import type { Project } from '../src/core/project.d.ts';

interface ReferenceAnalysis {
  name: string;
  bpm: number;
  key: Project['key'];
  mode: Project['mode'];
  chords: string[];
  sections: { bar: number; level: string }[];
  // Level of eight bands in dB, null for a silent file.
  bands: number[] | null;
}

export interface Snapshot {
  analysisResult: ReferenceAnalysis | null;
  project: Project | null | undefined;
  rev: number;
  sel: number;
  bar: number;
  tab: string;
  language: 'uk' | 'en';
  hosted: boolean;
  colors: readonly string[];
}
export interface Studio {
  subscribe(fn: () => void): () => void;
  getSnapshot(): Snapshot;
  notify(): void;
  commit(label: string, fn: (project: Project) => void, keep?: boolean): void;
  tr(key: string): string;
  actions: ProducerActions & ProducerSoundActions & Editor.EditorActions & TimelineActions & DialogActions & AutomationActions & {
    transportView(): {
      bpm: number; tone: string; tones: Record<string, string>; producerVisible: boolean;
      snap: number; mode: string; inStudio: boolean;
    };
    cycleView(): { cycle: string; range?: string };
    setGrid(value: number): void;
    railView(): {
      page: string; library: boolean; pane: string; language: { label: string; text: string } | null;
      account: { name: string; remaining: number; daily: number } | null;
    };
    toggleLibrary(): void;
    toggleMenu(): void;
    closeMenu(): void;
    changeTempo(value: string): void;
    changeTone(value: string): void;
    showMixer(): void;
    rewind(): void;
    togglePlay(): void;
    stopTransport(): void;
    recordTake(): void;
    toggleLoop(): void;
    toggleMetronome(): void;
    projectIdentity(): { name: string; saveState: string };
    renameProject(): void;
    closeRename(): void;
    undo(): void;
    redo(): void;
    headerView(): { tab: string; hosted: boolean; language: { label: string; text: string } | null };
    navigate(page: 'studio' | 'library' | 'reference' | 'projects'): void;
    toggleLanguage(): void;
    help(): void;
    openExport(): void;
    toggleProducer(): void;
    accountView(): {
      name: string; email: string; listState: 'loading' | 'ready' | 'error';
      pending: { id: string; name: string }[];
    };
    logout(): void;
    rescueProject(id: string, discard: boolean): void;
    creditsView(): {
      daily: number; remaining: number; reset: string; cost: number;
      shared: { remaining: number; limit: number; reset: string } | null;
      provider?: string; reason: string; disabled: boolean;
      engines: EngineSummary;
    };
    storageView(): { used: number; capacity: number; usedMB: string; capacityMB: string; count: number };
    analyzeArrangement(): void;
    authView(): { publicSite: boolean; register: boolean; outcome: string };
    authMode(register: boolean): void;
    signIn(values: { email: string; password: string; name?: string }): Promise<void>;
    googleEnabled(): Promise<boolean>;
    googleSignIn(): Promise<string>;
    projectHistory(): { name: string; log: string; labels: string[] };
    saveProject(): void;
    snapshot(): void;
    duplicate(): void;
    restoreHistory(index: number): void;
    projectCards(): {
      compact: boolean;
      rows: {
        id: string; name: string; tracks: number; lanes: [number, string][];
        current: boolean; shared: boolean; unsaved: boolean;
        key: string; bpm: number; duration: string; updated: string;
      }[];
    };
    newProject(): void;
    projectAction(index: number, action: 'open' | 'preview' | 'copy' | 'json' | 'rename' | 'trash'): void;
    homeFilters(): { search: string; sort: string };
    searchProjects(value: string): void;
    sortProjects(value: string): void;
    switchProjectView(): void;
    refreshProjects(): void;
    hasEditor(): boolean;
    returnToEditor(): void;
    openStems(): void;
    stopPreview(): void;
    showBin(): void;
    importFiles(): void;
    openLibrary(): void;
    toggleBrowser(): void;
    browserSounds(): {
      soundFilter: string; soundGroup: string; page: number; pages: number; total: number;
      synths: { key: string; name: string }[];
      items: { id: string; name: string; meta: string }[];
    };
    browseSounds(page: number, field?: 'search' | 'group', value?: string): void;
    useInstrument(key: string): void;
    insertSound(id: string, keys: boolean): void;
    soundMode(): 'local' | 'online';
    setSoundMode(mode: 'local' | 'online'): void;
    onlineView(): {
      source: 'vcsl' | 'stargate' | 'openverse'; draft: string; q: string;
      page: number; pages: number; total: number | null; importing: boolean;
      busy: boolean; done: boolean; error: string; notice: string;
      items: {
        id: string; name: string; source: string; creator: string; details: string;
        sourceUrl: string; licenseUrl: string; license: string;
        available: boolean; active: boolean; loading: boolean;
      }[];
    };
    selectSource(source: string): void;
    onlineDraft(value: string): void;
    quickSearch(query: string): void;
    searchOnline(page?: number): void;
    previewOnline(index: number): void;
    importOnline(index: number, keys: boolean): void;
    soundResults(): {
      page: number; pages: number; total: number;
      items: { id: string; name: string; category: string; note: string; tempo: string; color: string; favorite: boolean }[];
    };
    soundPage(index: number): void;
    hearSound(id: string): void;
    favorite(id: string): void;
    place(id: string): void;
    assign(id: string): void;
    info(id: string): void;
    soundFilters(): {
      query: string; cat: string; filterKey: string; filterTempo: string;
      favOnly: boolean; loopMood: number | ''; categories: string[]; keys: string[];
    };
    filterSounds(field: 'cat' | 'query' | 'filterKey' | 'filterTempo', value: string): void;
    toggleFavorites(): void;
    selectMood(index?: number): void;
    soundTarget(index: number): void;
    stopSound(): void;
    analyzeFile(input: HTMLInputElement): Promise<void>;
    tonality(result: ReferenceAnalysis): string;
    applyReference(result: ReferenceAnalysis): void;
    matchReference(result: ReferenceAnalysis): Promise<void>;
    adjust(index: number, field: 'vol' | 'pan', value: number): void;
    flip(index: number, field: 'mute' | 'solo' | 'lock'): void;
    decibels(value: number): string;
    mastering(): void;
    effects(index: number): void;
    mountIcon(element: HTMLElement, name: Editor.TrackIcon | 'notebook-pen' | 'wand-sparkles' | 'file-music' | 'sparkles' | 'volume-2' | 'volume-x' | 'headphones' | 'panel-bottom' | 'arrow-down-to-line' | 'moon' | 'wind' | 'audio-waveform' | 'layers-2' | 'git-branch' | 'arrow-up-right' | 'workflow' | 'dice-5' | 'send' | 'scissors' | 'crosshair' | 'zoom-in' | 'zoom-out' | 'square-pen' | 'copy-plus' | 'magnet' | 'arrows-up-from-line' | 'ellipsis' | 'maximize-2' | 'minimize-2' | 'text' | 'open' | 'lock' | 'mix' | 'heart' | 'left' | 'right' | 'play' | 'stop' | 'plus' | 'lib' | 'close' | 'studio' | 'upload' | 'layers' | 'trash' | 'loop' | 'copy' | 'export' | 'pen' | 'activity' | 'spark' | 'sliders-vertical' | 'settings' | 'logo' | 'folder' | 'circle-question-mark' | 'undo' | 'redo' | 'back' | 'rec' | 'metro', size?: number): void;
    renderFile(index: number, test?: boolean): Promise<void>;
    stems(): Promise<void>;
    midi(index?: number): void;
    projectFile(): void;
    credits(): string;
    saveCredits(): void;
  };
}
export { studio };

// Select only the fields an island needs. studio.getSnapshot() changes on
// notifications even when the selected value is unchanged, so cache the selected
// value and let useSyncExternalStore avoid redundant React renders.
export function useStudioSelector<T, K = Snapshot>(
  selector: (snapshot: Snapshot) => T,
  keySelector: (snapshot: Snapshot) => K = snapshot => snapshot as unknown as K,
): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const keyRef = useRef(keySelector);
  keyRef.current = keySelector;
  const cache = useRef<{ snapshot: Snapshot | null; key: K | undefined; result: T | undefined }>({
    snapshot: null,
    key: undefined,
    result: undefined,
  });
  const getSnapshot = useCallback(() => {
    const snapshot = studio.getSnapshot();
    if (cache.current.snapshot === snapshot) return cache.current.result as T;
    const key = keyRef.current(snapshot);
    if (cache.current.snapshot !== null && Object.is(cache.current.key, key)) {
      cache.current.snapshot = snapshot;
      return cache.current.result as T;
    }
    const result = selectorRef.current(snapshot);
    cache.current = { snapshot, key, result };
    return result;
  }, []);
  return useSyncExternalStore(studio.subscribe, getSnapshot, getSnapshot);
}
