export type SectionTime = Readonly<{ start: number; bars: number }>;
export type ProjectTime = Readonly<{ bpm: number; sections: readonly SectionTime[] }>;
export type LoopMode = 'project' | 'section' | 'bar' | 'range';

// Project positions are sixteenth notes. Section starts are zero-based bars.
export const bars = (x: Pick<ProjectTime, 'sections'>) =>
  x.sections.reduce((sum, section) => sum + section.bars, 0);

export const unit = (x: Pick<ProjectTime, 'bpm'>) => 15 / x.bpm;

export const projectSecs = (x: ProjectTime) => bars(x) * 16 * unit(x);

// Keep the original section object: the scheduler compares it by identity.
export const secAt = <S extends SectionTime>(x: { readonly sections: readonly S[] }, bar: number) =>
  x.sections.find(s => bar >= s.start && bar < s.start + s.bars) || x.sections.at(-1);

// The custom range uses inclusive, one-based bars. Playback ends at the exclusive step.
export const projectCycleRange = (
  x: Pick<ProjectTime, 'sections'>,
  bar: number,
  loop: boolean,
  mode: LoopMode,
  custom: readonly [number, number] | null,
): [number, number] => {
  if (loop && mode === 'range' && custom) {
    const end = Math.min(bars(x), custom[1]);
    return [16 * Math.min(custom[0] - 1, end - 1), 16 * end];
  }
  if (!loop || mode === 'project') return [0, bars(x) * 16];
  if (mode === 'section') {
    // A playable project always has at least one section.
    const section = secAt(x, bar)!;
    return [section.start * 16, (section.start + section.bars) * 16];
  }
  return [bar * 16, (bar + 1) * 16];
};
