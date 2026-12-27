import { useSyncExternalStore } from 'react';

// Describe only the fields islands really use. The full shape is checked in server/projects.mjs.
export interface Track {
  name: string;
  inst: 'drum' | 'synth' | 'sample' | 'audio' | 'fm';
  vol: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  lock: boolean;
  notes: { n: number; s: number; d: number; v: number; src?: string }[];
}
export interface Project { id: string; name: string; bpm: number; tracks: Track[] }
export interface Snapshot {
  project: Project;
  rev: number;
  sel: number;
  bar: number;
  tab: string;
  language: 'uk' | 'en';
  hosted: boolean;
}
export interface StudioBridge {
  subscribe(fn: () => void): () => void;
  getSnapshot(): Snapshot;
  notify(): void;
  commit(label: string, fn: (project: Project) => void, keep?: boolean): void;
  tr(key: string): string;
  actions: Record<string, never>;
}
declare global { interface Window { studioBridge: StudioBridge } }

export const bridge = window.studioBridge;
// `project` is one object that legacy code mutates in place. Never compare it with ===,
// never put it in useMemo/useEffect dependencies, never wrap islands in React.memo.
export const useStudio = () => useSyncExternalStore(bridge.subscribe, bridge.getSnapshot);
