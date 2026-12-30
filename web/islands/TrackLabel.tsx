import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';
import { nativeChange } from '../nativeChange';
import type { Lane } from '../timeline';

const { actions, tr } = studio;

function LaneSlider({ index, field, lane }: { index: number; field: 'vol' | 'pan'; lane: Lane }) {
  const pan = field === 'pan';
  const title = (v: number) => pan ? tr("Панорама") + ' · ' + Math.round(v * 100) + '%'
    : tr("Гучність") + ' · ' + actions.decibels(v);
  return <input id={field + index} type="range" className={pan ? 'panInline' : undefined}
    min={pan ? -1 : 0} max={pan ? 1 : 1.35} step={.01} defaultValue={lane.track[field]}
    title={title(lane.track[field])} aria-label={(pan ? tr("Панорама ·") : tr("Гучність ·")) + ' ' + lane.track.name}
    onInput={({ currentTarget: input }) => { input.title = title(+input.value); }}
    onDoubleClick={pan ? () => actions.adjustLane(index, field, 0) : undefined}
    ref={node => {
      // The input keeps its own value while it is dragged, so set it again on every refresh.
      if (node) { node.value = String(lane.track[field]); node.title = title(lane.track[field]); }
      return nativeChange(value => actions.adjustLane(index, field, +value))(node);
    }}/>;
}

export function TrackLabel({ lane, index, recording }: { lane: Lane; index: number; recording: boolean }) {
  const { track, selected, effects, instrument, icon, armed } = lane;
  const chain = effects.slice(0, 2);
  if (!chain.length) chain.push('+ FX');
  if (effects.length > 2) chain.push('+' + (effects.length - 2));
  const options = () => actions.laneOptions(index);
  const lockTitle = tr("Захист від продюсера і редагування");
  return <div className={selected ? 'label sel' : 'label'} onContextMenu={e => { e.preventDefault(); options(); }}>
    <button className="trackPick" title={track.name} onClick={() => actions.focusLane(index)} onDoubleClick={options}>
      <span className="badge"><StudioIcon name={icon} size={18}/></span>
      <span className="laneTitle">{track.name}<small>{instrument}</small></span>
    </button>
    <div className="fxRail">{chain.map((name, i) =>
      <button key={i} className="ghost" onClick={() => actions.laneEffects(index, true)}>{name}</button>)}</div>
    <div className="laneActions">
      <button className={track.mute ? 'tiny muted' : 'tiny'} title={tr("Вимкнути звук")}
        aria-pressed={!!track.mute} onClick={() => actions.flip(index, 'mute')}>M</button>
      <button className={track.solo ? 'tiny solo' : 'tiny'} title={tr("Соло")}
        aria-pressed={!!track.solo} onClick={() => actions.flip(index, 'solo')}>S</button>
      <button className={track.lock ? 'square tiny on' : 'square tiny'} title={lockTitle} aria-label={lockTitle}
        aria-pressed={!!track.lock} onClick={() => actions.flip(index, 'lock')}><StudioIcon name={track.lock ? 'lock' : 'open'}/></button>
      <button className="tiny" title={tr("Ефекти")} onClick={() => actions.laneEffects(index, false)}>FX</button>
      <LaneSlider index={index} field="vol" lane={lane}/><LaneSlider index={index} field="pan" lane={lane}/>
    </div>
    <div className="tinyLevel"><i id={'meter' + index}/></div>
    {track.inst === 'audio' && <button className={'square armTrack tiny' + (armed ? ' on' : '')}
      title={tr("Запис на цю доріжку")} aria-label={tr("Запис на цю доріжку")} aria-pressed={armed}
      disabled={track.lock || recording} onClick={() => actions.armLane(index)}><StudioIcon name="rec"/></button>}
  </div>;
}
