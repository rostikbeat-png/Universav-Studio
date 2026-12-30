import { studio, useStudioSelector } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;
type Card = ReturnType<typeof actions.projectCards>['rows'][number];

function ArrangementPreview({ row, colors }: { row: Card; colors: readonly string[] }) {
  const height = 140 / Math.max(7, row.lanes.length);
  return <span className="arrPreview">
    <svg viewBox="0 0 512 144" preserveAspectRatio="none" aria-hidden="true">
      {row.lanes.map(([kind, bits], lane) => Array.from(bits.matchAll(/1+/g), segment =>
        <rect key={lane + '-' + segment.index} x={2 + segment.index * 3.97}
          width={Math.max(2, segment[0].length * 3.97 - 2)} y={2 + lane * height}
          height={height - 2} rx="2" fill={colors[kind]} fillOpacity=".29"
          stroke={colors[kind]} strokeWidth=".8" />
      ))}
    </svg>
    <span className="tags">{row.key && <i>{row.key}</i>}<i>4/4</i><i>{row.bpm} BPM</i><i>{row.duration}</i></span>
  </span>;
}

export function ProjectCards() {
  const colors = useStudioSelector(snapshot => snapshot.colors, snapshot => snapshot.colors);
  const { rows, compact } = actions.projectCards();
  return <div id="shelf" className={compact ? 'list' : ''}>
    <button id="newLocal" onClick={actions.newProject}>
      <span><StudioIcon name="plus" size={33} /></span>
      <b>{tr("Новий проєкт")}</b><small>{tr("Почати з нуля")}</small>
    </button>
    {rows.map((row, i) =>
      <article key={row.id} className={row.current ? 'sessionRow current' : 'sessionRow'} data-index={i}>
        <button className="sessionOpen" onClick={() => actions.projectAction(i, 'open')}>
          <ArrangementPreview row={row} colors={colors} />
          <b>{(row.shared ? '↗ ' : '') + row.name}</b>
          <small>{row.tracks + ' ' + tr("дор.") + ' · ' + row.updated}</small>
        </button>
        <div className="cardControls">
          <IconButton name="play" label={tr("Прослухати")} onClick={() => actions.projectAction(i, 'preview')} />
          <IconButton name="copy" label={tr("Зробити копію")} onClick={() => actions.projectAction(i, 'copy')} />
          <IconButton name="export" label={tr("Копія JSON")} onClick={() => actions.projectAction(i, 'json')} />
          {!row.shared && <>
            <IconButton name="pen" label={tr("Перейменувати")} onClick={() => actions.projectAction(i, 'rename')} />
            <IconButton name="trash" label={tr("Видалити")} onClick={() => actions.projectAction(i, 'trash')} />
          </>}
        </div>
        {row.unsaved && <small className="warn">{tr("Не збережено")}</small>}
      </article>)}
  </div>;
}
