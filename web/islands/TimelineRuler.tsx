import type { CSSProperties } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

export function position(start: number, bars: number, total: number) {
  return { left: start / total * 100 + '%', width: 'calc(' + bars / total * 100 + '% - 1px)' };
}

export function TimelineRuler() {
  const { total, bar, range, sections } = actions.rulerView();
  return <>
    <div className="label spread" id="label0">
      <button className="addLane" aria-label={tr("Додати доріжку")} onClick={actions.addTrack}>
        <StudioIcon name="plus" size={16}/><span>{tr("Доріжка")}</span>
      </button>
      <IconButton name="ellipsis" label={tr("Параметри доріжки")} onClick={() => actions.trackOptions()}/>
      <button className="addSection" title={tr("Секції")} onClick={actions.editSections}>
        <StudioIcon name="plus" size={14}/><span>{tr("Секція")}</span>
      </button>
    </div>
    <div className="strip" id="ribbon">
      {sections.map(({ start, bars, label, active, color }) =>
        <button key={start} className={active ? 'section active' : 'section'}
          style={{ ...position(start, bars, total), '--s': color } as CSSProperties}
          title={label + ' · ' + (start + 1) + '–' + (start + bars)}
          onClick={() => actions.editorBar(start)}>{label}</button>)}
      {Array.from({ length: total }, (_, i) => {
        const selected = range && i + 1 >= range[0] && i + 1 <= range[1];
        return <button key={i} data-bar={i} aria-current={i === bar ? 'location' : undefined}
          className={'barNo' + (selected ? ' inRange' : '') + (i === bar ? ' here' : '')}
          style={position(i, 1, total)} onClick={() => actions.editorBar(i)}>{i + 1}</button>;
      })}
      <i id="playhead"/>
    </div>
  </>;
}
