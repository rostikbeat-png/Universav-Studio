import type { MixGenre } from '../src/core/tone-match.ts';
import type { MixReason, MixRole, MixSpace } from '../src/core/auto-mix.ts';
import type { MixAdvice } from '../src/core/mix-advice.ts';
import type { TrackIcon } from './editor';

export type MixStep = 'parts' | 'mix' | 'master';
export type ToneMatch = 'genre' | 'reference' | 'none';
type Level = { lufs: number; peak: number | null; crest: number };
type Change = [before: number, after: number];

export interface MixReport {
  // First and last bar of the measured place.
  bars: Change;
  advice: MixAdvice[];
  locked: number;
  // Names of the tracks without an audible signal.
  silent: string[];
  // Null when the present mix is silent.
  before: Level | null;
  after: Level;
  parts: {
    index: number; name: string; role: MixRole; volume: Change; pan: Change;
    cut: number; gains: number[]; reasons: MixReason[]; pressure: number; space: number;
  }[];
}

export interface MixActions {
  openMixMaster(step?: MixStep): void;
  mixView(): {
    step: MixStep; busy: boolean; applied: boolean; space: MixSpace; genre: MixGenre;
    progress: { done: number; total: number } | null;
    parts: {
      index: number; name: string; role: MixRole; color: string; icon: TrackIcon;
      locked: boolean; muted: boolean; empty: boolean;
    }[];
    report: MixReport | null;
  };
  mixStep(step: MixStep): void;
  mixRole(index: number, role: MixRole): void;
  mixGenre(genre: MixGenre): void;
  mixSpace(space: MixSpace): void;
  hearPart(index: number): void;
  runMix(): void;
  cancelMix(): void;
  auditionMix(after: boolean): void;
  applyMix(): void;
  masterMatch(match: ToneMatch): void;
  masterAmount(amount: number): void;
  masterReference(file: File): void;
}
