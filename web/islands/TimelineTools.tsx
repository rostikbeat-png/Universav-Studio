import { useReducer } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

// What can be done with the clip under the position. It floats over the foot of the timeline.
export function ClipTools() {
  const { exists, split, bar, name } = actions.regionTools();
  if (!exists) return null;
  return <div className="clipBar" role="toolbar" aria-label={tr("Кліп")}>
    <span className="clipBarName">{name}</span>
    <IconButton name="copy" id="copyRegion" label={tr("Зробити копію")} onClick={() => actions.editRegion('copy')}/>
    <IconButton name="scissors" id="splitRegion" disabled={!split} label={tr("Розрізати") + ' · ' + (bar + 1)}
      onClick={() => actions.editRegion('split')}/>
    <IconButton name="ellipsis" label={tr("Фрагмент")} onClick={actions.clipTools}/>
    <IconButton name="sparkles" label={tr("Сказати продюсеру про цей кліп")} onClick={actions.clipToProducer}/>
    <IconButton name="trash" id="deleteRegion" extra="danger" label={tr("Прибрати кліп")} onClick={() => actions.editRegion('delete')}/>
  </div>;
}

const heights = { low: "низька", medium: "середня", high: "висока" };

export function ViewTools() {
  const view = actions.timelineTools();
  const [, update] = useReducer((n: number) => n + 1, 0);
  return <div className="viewTools" role="toolbar" aria-label={tr("Масштаб")}>
    <span className="detailsCount">{view.total} {tr("такт. ·")} {view.time}</span>
    <IconButton name="crosshair" extra={view.follow ? 'on' : ''} label={tr("Слідкувати за курсором")}
      onClick={() => { actions.toggleFollow(); update(); }}/>
    <IconButton name="chevrons-up-down" extra="laneSize" label={tr("Висота доріжок") + ' · ' + tr(heights[view.height] ?? heights.medium)}
      onClick={() => { actions.resizeLanes(); update(); }}/>
    <IconButton name="zoom-out" label={tr("Зменшити масштаб")} onClick={() => actions.timelineZoom(.8)}/>
    <button className="ghost mono" title={tr("Уся пісня")} onClick={() => actions.timelineZoom(1)}>{view.zoom}%</button>
    <IconButton name="zoom-in" label={tr("Збільшити масштаб")} onClick={() => actions.timelineZoom(1.25)}/>
    {!view.dock && <button className="ghost dockOpen" title={tr("Відкрити редактор")} onClick={actions.openEditor}>
      <StudioIcon name="panel-bottom" size={16}/></button>}
  </div>;
}
