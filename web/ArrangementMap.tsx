// The tracks of a project as clips on black. Every lane is a string of 128 marks.
export function ArrangementMap({ lanes, sections, bars = 1 }: {
  lanes: string[]; sections?: { start: number; bars: number }[]; bars?: number;
}) {
  const height = 140 / Math.max(6, lanes.length);
  return <svg className="hm-map" viewBox="0 0 512 144" preserveAspectRatio="none" aria-hidden="true">
    {lanes.map((bits, lane) => Array.from(bits.matchAll(/1+/g), part =>
      <rect key={lane + '-' + part.index} x={part.index * 4 + 1} width={Math.max(2, part[0].length * 4 - 2)}
        y={2 + lane * height} height={Math.max(2, height - 3)} rx="2" />))}
    {sections?.map(z => <rect key={z.start} className="hm-section" x={z.start / bars * 512 + 1}
      width={z.bars / bars * 512 - 2} y="56" height="32" rx="3" />)}
  </svg>;
}
