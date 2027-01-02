import type { CSSProperties } from 'react';
import type { DemoView } from '../home';
import { studio } from '../studio';

const { tr } = studio;

// A drawing of the studio page: the rail, one bar, the timeline, the dock with notes and the producer. The notes are
// those of the demo beat (templates.js), so what is heard is what is seen. While it plays, src/stage.js lights the clips
// and the notes: it finds them by data-track and data-from.
const LEFT = 170, STEP = 528 / 128, LANE = 55, MELODY = 3;
const names = ["Ударні", "Бас", "Акорди", "Мелодія", "Атмосфера"];
const levels = [24, 18, 16, 13, 9];
const black = [1, 3, 6, 8, 10];
const across = (step: number) => +(step * STEP).toFixed(1);

export function StudioPicture({ demo }: { demo: DemoView }) {
  const bubble = (key: string) => tr(key).split('|'), { colors } = studio.getSnapshot();
  const colour = (kind: number) => ({ '--c': colors[kind] }) as CSSProperties;
  // A beat has a row for every sound, a melody keeps the distances between its pitches.
  const rows = demo.lanes.map(({ drum, notes }) => {
    const pitches = [...new Set(notes.map(note => note.n))].sort((a, b) => b - a), top = pitches[0];
    const row = (n: number) => drum ? pitches.indexOf(n) : top - n;
    return { top, row, count: row(pitches[pitches.length - 1]) + 1 };
  });
  const flat = (lane: number, from: number, to: number) => {
    const { row, count } = rows[lane], { drum, notes } = demo.lanes[lane], step = 34 / count;
    return notes.filter(({ s }) => s >= from && s < to).map(({ s, n, d }) =>
      `M${across(s - from)} ${(15 + step * (row(n) + .5)).toFixed(1)}h${Math.max(2, across(drum ? .6 : Math.min(d, to - s) - .2))}`).join('');
  };
  const { top, count } = rows[MELODY], key = 153 / count;
  return <svg className="hm-studio" viewBox="0 0 960 540" role="img" aria-label={tr("Малюнок вікна студії: доріжки з кліпами, ноти вибраного кліпу та чат із продюсером")}>
    <rect className="s-page" width="960" height="540" />
    <g className="s-line"><path d="M44 44.5H960M44.5 44V540M700.5 44V540M44 352.5H700M44 78.5H700M164.5 44V352M44 384.5H700M127.5 384V540" /></g>
    <g className="s-icon">
      <path d="M12 22v6m5-9v12m5-15v18m5-13v8" />
      <path d="M15 66h14v14H15zM15 104h14M15 110h14M15 116h9M15 144v14m7-10v10m7-14v14M16 184h12m-12 7h12m-12 7h12" />
      <path d="M176 22h12m-6-6v12M210 17v10m-4-6 4-4 4 4" />
    </g>
    <text x="58" y="27" className="s-ink">{demo.name}</text>
    <text x="244" y="27" className="s-sub">{demo.bpm} BPM</text><text x="312" y="27" className="s-sub">{demo.key}</text>
    <rect className="s-accent" x="868" y="9" width="78" height="26" rx="8" /><text x="907" y="26" textAnchor="middle" className="s-white">{tr("Експорт")}</text>

    {demo.sections.map(({ name, start, steps }) => <g key={start}>
      <rect className="s-section" x={LEFT + across(start)} y="50" width={across(steps) - 2} height="22" rx="5" />
      <text x={LEFT + 9 + across(start)} y="65" className="s-ink s-small">{name}</text></g>)}
    {demo.lanes.map(({ kind }, lane) => <g key={lane} className="s-track" data-track={lane} style={colour(kind)} transform={`translate(45 ${79 + lane * LANE})`}>
      <rect className="s-block" width="74" height="53" /><rect className="s-stripe" width="3" height="53" />
      <text x="10" y="19" className="s-ink s-small">{tr(names[lane])}</text>
      <rect className="s-mix" x="74" width="45" height="53" />
      <rect className="s-lit" x="80" y="8" width="17" height="14" rx="2" /><text x="88.5" y="19" textAnchor="middle" className="s-dark s-small">{lane + 1}</text>
      <rect className="s-field" x="100.5" y="8.5" width="13" height="13" rx="2" /><text x="107" y="19" textAnchor="middle" className="s-sub s-small">S</text>
      <rect className="s-field" x="80.5" y="28.5" width="33" height="13" rx="2" /><rect className="s-level" x="81" y="29" width={levels[lane]} height="12" />
      <rect className="s-lane" x="120" width="535" height="53" />
      {demo.sections.map(({ start, steps }, i) => demo.lanes[lane].notes.some(({ s }) => s >= start && s < start + steps) && <g key={start} className="s-region" data-from={demo.start + start} data-to={demo.start + start + steps}
        transform={`translate(${LEFT - 45 + across(start)} 0)`}>
        <rect className="s-clip" width={across(steps) - 1} height="53" /><rect className="s-head" width={across(steps) - 1} height="11" />
        <path className="s-notes" d={flat(lane, start, start + steps)} />
        {lane === MELODY && i === 0 && <rect className="s-on" x="1" y="1" width={across(steps) - 3} height="51" />}
      </g>)}
    </g>)}

    <text x="58" y="373" className="s-ink">{tr("Мелодія")}</text>
    <text x="172" y="373" className="s-ink">{tr("Ноти")}</text><text x="228" y="373" className="s-sub">{tr("Ефекти")}</text>
    {[0, 1, 2, 3].map(i => <g key={i} className="s-knob" transform={`translate(${66 + i % 2 * 40} ${420 + (i >> 1) * 62})`}>
      <path d="M-9.2 9.2A13 13 0 1 1 9.2 9.2" /><path className="s-turn" d={["M-9.2 9.2A13 13 0 0 1 0-13", "M-9.2 9.2A13 13 0 0 1-13 0", "M-9.2 9.2A13 13 0 0 1 9.2-9.2", "M-9.2 9.2A13 13 0 0 1-9.2-9.2"][i]} /></g>)}
    {Array.from({ length: count }, (_, row) => <g key={row}>
      <rect className={black.includes((top - row) % 12) ? 's-black' : 's-key'} x="128" y={386 + row * key} width="40" height={key - .8} />
      <path className="s-grid" d={`M170 ${(386 + (row + 1) * key).toFixed(1)}H700`} /></g>)}
    {Array.from({ length: 33 }, (_, i) => <path className={i % 4 ? 's-grid' : 's-grid s-bar'} key={i} d={`M${LEFT + across(i * 4)} 385V540`} />)}
    <g className="s-track" data-track={MELODY} style={colour(demo.lanes[MELODY].kind)}>{demo.lanes[MELODY].notes.map(({ s, n, d }, i) =>
      <rect className="s-note" key={i} data-from={demo.start + s} data-to={demo.start + s + d} x={LEFT + across(s)} y={(386 + (top - n) * key).toFixed(1)}
        width={Math.max(3, across(d) - 1)} height={key - .8} rx="1.5" />)}</g>

    <text x="718" y="70" className="s-ink">{tr("Продюсер")}</text>
    <rect className="s-user" x="776" y="90" width="170" height="38" rx="10" />
    <text x="788" y="113" className="s-ink s-small">{tr("Темний треп, 140 BPM")}</text>
    {bubble("Ось варіант. Послухайте|його перед тим, як прийняти.").map((line, i) => <text key={i} x="718" y={162 + i * 18} className="s-sub s-small">{line}</text>)}
    <rect className="s-box" x="716" y="196" width="230" height="106" rx="10" />
    <g className="s-track" style={colour(demo.lanes[MELODY].kind)} transform="translate(728 196) scale(.78 1.2)"><path className="s-notes" d={flat(MELODY, 0, demo.sections[0].steps)} /></g>
    <rect className="s-section" x="728" y="270" width="92" height="22" rx="6" /><text x="774" y="285" textAnchor="middle" className="s-ink s-small">{tr("Прослухати")}</text>
    <rect className="s-section" x="828" y="270" width="92" height="22" rx="6" /><text x="874" y="285" textAnchor="middle" className="s-ink s-small">{tr("Прийняти")}</text>
    <rect className="s-box" x="716" y="466" width="230" height="58" rx="10" />
    <text x="730" y="490" className="s-sub s-small">{tr("Опишіть, що змінити…")}</text>
    <rect className="s-accent" x="914" y="494" width="24" height="24" rx="7" /><path className="s-arrow" d="M921 508l5-5 5 5m-5-5v9" />
  </svg>;
}

// The playhead over the drawing, and a mark for every track that a note strikes. src/stage.js moves them.
export function PictureLine({ demo }: { demo: DemoView }) {
  const { colors } = studio.getSnapshot();
  return <div className="hm-line" aria-hidden="true"><i id="trialLine" key={String(demo.playing)}>{demo.lanes.map(({ kind }, lane) =>
    <i key={lane} className="strike" style={{ '--c': colors[kind], '--i': lane } as CSSProperties} />)}</i></div>;
}
