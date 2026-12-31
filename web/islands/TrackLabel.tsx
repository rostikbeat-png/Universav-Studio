import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';
import { Knob } from '../Knob';
import { nativeChange } from '../nativeChange';
import type { Lane } from '../timeline';

const { actions, tr } = studio;

function Volume({ index, lane }: { index: number; lane: Lane }) {
  const title = (v: number) => tr("Гучність") + ' · ' + actions.decibels(v);
  return <input id={'vol' + index} type="range" className="laneVolume" min={0} max={1.35} step={.01} defaultValue={lane.track.vol}
    title={title(lane.track.vol)} aria-label={tr("Гучність ·") + ' ' + lane.track.name}
    onInput={({ currentTarget: input }) => { input.title = title(+input.value); actions.previewLane(index, 'vol', +input.value); }}
    ref={node => {
      // The input keeps its own value while it is dragged, so set it again on every refresh.
      if (node) { node.value = String(lane.track.vol); node.title = title(lane.track.vol); }
      return nativeChange(value => actions.adjustLane(index, 'vol', +value))(node);
    }}/>;
}

export const panText = (v: number) => Math.abs(v) < .005 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100);

const curveOpen = () => !!actions.timelineTracks().curve;

export function TrackLabel({ lane, index, recording, curve }: { lane: Lane; index: number; recording: boolean; curve: boolean }) {
  const { track, selected, effects, instrument, icon, armed } = lane;
  const options = () => actions.laneOptions(index);
  const lockTitle = tr("Захист від продюсера і редагування");
  const audio = track.inst === 'audio', removable = index >= 7;
  const removeTitle = removable ? tr("Видалити доріжку") : tr("Очистити доріжку");
  return <div className={selected ? 'label sel' : 'label'} onContextMenu={e => { e.preventDefault(); options(); }}>
    <button className="trackPick" title={track.name} onClick={() => actions.focusLane(index)} onDoubleClick={options}>
      <StudioIcon name={icon} size={15}/>
      <span className="laneTitle">{track.name}<small>{instrument}</small></span>
    </button>
    <div className="laneActions">
      <button className={track.mute ? 'square muted' : 'square'} title={tr("Вимкнути звук")} aria-label={tr("Вимкнути звук")}
        aria-pressed={!!track.mute} onClick={() => actions.flip(index, 'mute')}><StudioIcon name={track.mute ? 'volume-x' : 'volume-2'} size={15}/></button>
      <button className={track.solo ? 'square solo' : 'square'} title={tr("Соло")} aria-label={tr("Соло")}
        aria-pressed={!!track.solo} onClick={() => actions.flip(index, 'solo')}><StudioIcon name="headphones" size={15}/></button>
      {audio && <button className={'square armTrack' + (armed ? ' on' : '')}
        title={tr("Запис на цю доріжку")} aria-label={tr("Запис на цю доріжку")} aria-pressed={armed}
        disabled={track.lock || recording} onClick={() => actions.armLane(index)}><StudioIcon name="rec" size={13}/></button>}
      <button className={track.lock ? 'square laneLock on' : 'square laneLock'} title={lockTitle} aria-label={lockTitle}
        aria-pressed={!!track.lock} onClick={() => actions.flip(index, 'lock')}><StudioIcon name={track.lock ? 'lock' : 'open'} size={14}/></button>
      <button className={curve ? 'square laneCurve on' : 'square laneCurve'} title={tr("Автоматизація")} aria-label={tr("Автоматизація")}
        aria-pressed={curve} onClick={() => { if (!selected) actions.focusLane(index); if (selected || !curveOpen()) actions.toggleCurve(); }}>
        <StudioIcon name="activity" size={14}/></button>
      <button className="square laneRemove" title={removeTitle} aria-label={removeTitle}
        onClick={() => actions.removeLane(index)}><StudioIcon name="trash" size={15}/></button>
    </div>
    <div className="laneMix">
      <Volume index={index} lane={lane}/>
      <Knob id={'pan' + index} label={tr("Панорама ·") + ' ' + track.name} value={track.pan} min={-1} max={1} step={.01} rest={0} size={24} curve={track.curves?.pan?.length ? tr("Панорамою керує крива автоматизації") : undefined}
        text={panText} onPreview={value => actions.previewLane(index, 'pan', value)} onCommit={value => actions.adjustLane(index, 'pan', value)}/>
      <button className={effects.length ? 'fxCapsule on' : 'fxCapsule'} title={effects.join(', ') || tr("Ефекти")}
        onClick={() => actions.laneEffects(index, true)}>FX{effects.length > 0 && <b>{effects.length}</b>}</button>
    </div>
    <div className="tinyLevel"><i id={'meter' + index}/></div>
  </div>;
}
