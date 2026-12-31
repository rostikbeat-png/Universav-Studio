import { studio } from '../studio';

const { tr } = studio;

// A drawing of the studio page: the rail, one bar, the timeline, the dock with notes and the producer.
const lanes: [string, [number, number, string?][]][] = [
  ["Ударні", [[0, 150], [152, 224], [378, 148]]],
  ["Бас", [[76, 74], [152, 224], [378, 148]]],
  ["Акорди", [[0, 150], [152, 110], [264, 112], [378, 148]]],
  ["Мелодія", [[152, 110], [378, 148]]],
  ["Вокал", [[190, 178], [378, 124]]],
];
const notes = [[0, 5, 30], [34, 3, 14], [52, 4, 30], [86, 1, 44], [134, 5, 30], [168, 6, 14], [186, 7, 48], [238, 4, 30],
  [272, 3, 14], [290, 2, 30], [324, 0, 62], [390, 5, 30], [424, 3, 14], [442, 4, 60]];

export function StudioPicture() {
  const bubble = (key: string) => tr(key).split('|');
  return <svg className="hm-studio" viewBox="0 0 960 540" role="img" aria-label={tr("Малюнок вікна студії: доріжки з кліпами, ноти вибраного кліпу та чат із продюсером")}>
    <rect className="s-page" width="960" height="540" />
    <g className="s-line"><path d="M44 44.5H960M44.5 44V540M700.5 44V540M44 352.5H700M44 78.5H700M164.5 44V352M44 384.5H700" /></g>
    <g className="s-icon">
      <path d="M12 22v6m5-9v12m5-15v18m5-13v8" />
      <path d="M15 66h14v14H15zM15 104h14M15 110h14M15 116h9M15 144v14m7-10v10m7-14v14M16 184h12m-12 7h12m-12 7h12" />
      <path d="M210 22h12m-6-6v12M250 17v10m-4-6 4-4 4 4" />
    </g>
    <text x="58" y="27" className="s-ink">{tr("Нічний ескіз")}</text>
    <circle className="s-play" cx="470" cy="22" r="13" /><path className="s-dark" d="M466 16l10 6-10 6z" />
    <circle className="s-rec" cx="504" cy="22" r="6" />
    <text x="336" y="27" className="s-sub">120 BPM</text><text x="402" y="27" className="s-sub">D min</text>
    <rect className="s-accent" x="868" y="9" width="78" height="26" rx="8" /><text x="907" y="26" textAnchor="middle" className="s-white">{tr("Експорт")}</text>

    {[["Вступ", 0, 150], ["Куплет", 152, 224], ["Приспів", 378, 148]].map(([name, x, width]) => <g key={name}>
      <rect className="s-section" x={170 + +x} y="50" width={width} height="22" rx="5" />
      <text x={179 + +x} y="65" className="s-ink s-small">{tr(name as string)}</text></g>)}
    {lanes.map(([name, clips], lane) => <g key={name} transform={`translate(0 ${82 + lane * 54})`}>
      <text x="58" y="22" className={lane === 3 ? 's-ink' : 's-sub'}>{tr(name)}</text>
      <path className="s-level" d="M58 36h84" /><path className="s-levelOn" d={`M58 36h${40 + lane * 9 % 34}`} />
      {clips.map(([x, width], i) => <g key={x} transform={`translate(${170 + x} 2)`}>
        <rect className={lane === 3 && i === 1 ? 's-clip on' : 's-clip'} width={width} height="46" rx="5" />
        <path className="s-head" d={`M1 6q0-5 5-5h${width - 12}q5 0 5 5v7H1z`} />
        {lane === 4 ? <path className="s-wave" d={Array.from({ length: Math.floor(width / 4) - 2 }, (_, n) => {
          const size = 2 + 11 * Math.abs(Math.sin(n * .7) * Math.sin(n * .19 + 1));
          return `M${6 + n * 4} ${29 - size}v${size * 2}`;
        }).join('')} /> : <path className="s-notes" d={Array.from({ length: Math.floor(width / 12) - 1 }, (_, n) =>
          `M${7 + n * 12} ${lane === 0 ? 20 + n % 3 * 9 : 22 + (n * 7 + lane * 5) % 18}h${lane === 0 ? 3 : 8}`).join('')} />}
      </g>)}
    </g>)}
    <path className="s-now" d="M340 78V352" />

    <text x="58" y="373" className="s-ink">{tr("Мелодія")}</text>
    <text x="180" y="373" className="s-sub">{tr("Ноти")}</text><text x="236" y="373" className="s-sub">{tr("Ефекти")}</text>
    {Array.from({ length: 8 }, (_, row) => <g key={row}>
      <rect className={[1, 3, 6].includes(row) ? 's-black' : 's-key'} x="45" y={386 + row * 19} width="42" height="17" />
      <path className="s-grid" d={`M88 ${404 + row * 19}H700`} /></g>)}
    {Array.from({ length: 9 }, (_, i) => <path className="s-grid" key={i} d={`M${88 + i * 68} 385V540`} />)}
    {notes.map(([x, row, width]) => <rect className="s-note" key={x} x={92 + x * 1.15} y={388 + row * 19} width={width} height="14" rx="3" />)}

    <text x="718" y="70" className="s-ink">{tr("Продюсер")}</text>
    <rect className="s-user" x="742" y="90" width="204" height="58" rx="10" />
    {bubble("Темний треп, 140 BPM,|наприкінці спокійніше").map((line, i) => <text key={i} x="754" y={114 + i * 18} className="s-ink s-small">{line}</text>)}
    {bubble("Ось варіант. Послухайте|його перед тим, як прийняти.").map((line, i) => <text key={i} x="718" y={182 + i * 18} className="s-sub s-small">{line}</text>)}
    <rect className="s-box" x="716" y="216" width="230" height="86" rx="10" />
    <path className="s-notes" d="M730 236h26m8 0h40m8 0h30m8 0h70M730 248h52m10 0h62m10 0h42M752 260h44m12 0h80" />
    <rect className="s-section" x="728" y="272" width="92" height="22" rx="6" /><text x="774" y="287" textAnchor="middle" className="s-ink s-small">{tr("Прослухати")}</text>
    <rect className="s-section" x="828" y="272" width="92" height="22" rx="6" /><text x="874" y="287" textAnchor="middle" className="s-ink s-small">{tr("Прийняти")}</text>
    <rect className="s-box" x="716" y="466" width="230" height="58" rx="10" />
    <text x="730" y="490" className="s-sub s-small">{tr("Опишіть, що змінити…")}</text>
    <rect className="s-accent" x="914" y="494" width="24" height="24" rx="7" /><path className="s-arrow" d="M921 508l5-5 5 5m-5-5v9" />
  </svg>;
}
