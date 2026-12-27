import { useSyncExternalStore } from 'react';

import type { Project } from '../src/core/project.d.ts';

export interface Snapshot {
  project: Project | null | undefined;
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
