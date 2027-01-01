import type { CSSProperties } from 'react';
import { studio } from './studio';

// Every track has its kind, which gives the colour, and a string of 128 marks: 1 where the track sounds.
export type MapLane = [kind: number, marks: string];

// The tracks of a project as clips on black, in the same colours as in the studio.
export function ArrangementMap({ lanes, sections, bars = 1 }: {
  lanes: MapLane[]; sections?: { start: number; bars: number }[]; bars?: number;
}) {
  const height = 140 / Math.max(6, lanes.length), { colors } = studio.getSnapshot();
  return <svg className="hm-map" viewBox="0 0 512 144" preserveAspectRatio="none" aria-hidden="true">
    {lanes.map(([kind, marks], lane) => <g key={lane} style={{ '--c': colors[kind] } as CSSProperties}>{Array.from(marks.matchAll(/1+/g), part =>
      <rect key={part.index} x={part.index * 4 + 1} width={Math.max(2, part[0].length * 4 - 2)}
        y={2 + lane * height} height={Math.max(2, height - 3)} />)}</g>)}
    {sections?.map(z => <rect key={z.start} className="hm-section" x={z.start / bars * 512 + 1}
      width={z.bars / bars * 512 - 2} y="56" height="32" rx="3" />)}
  </svg>;
}
