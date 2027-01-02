import { studio, useStudioSelector } from '../studio';
import { StudioIcon } from '../StudioIcon';
import { ValueField, type ControlProps } from '../Knob';
import type { Lane } from '../timeline';
import type { Track } from '../../src/core/project.d.ts';

const { actions, tr } = studio;

export const panText = (v: number) => Math.abs(v) < .005 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100);

export const panMoves = (track: Track) => track.curves?.pan?.length ? tr("Панорамою керує крива автоматизації") : undefined;

// The number lights while the track is on, a click switches it off. S plays the track alone.
export function TrackSwitches({ track, index }: { track: Track; index: number }) {
  const mute = tr("Вимкнути звук"), solo = tr("Соло");
  return <>
    <button className={track.mute ? 'laneNumber' : 'laneNumber on'} title={mute} aria-label={index + 1 + ' · ' + mute}
      aria-pressed={!!track.mute} onClick={() => actions.flip(index, 'mute')}>{index + 1}</button>
    <button className={track.solo ? 'laneSolo on' : 'laneSolo'} title={solo} aria-label={solo}
      aria-pressed={!!track.solo} onClick={() => actions.flip(index, 'solo')}>S</button>
  </>;
}

const curveOpen = () => !!actions.timelineTracks().curve;

// A change of the level does not draw the timeline again, so these two fields follow the project by themselves:
// the same level is in the mixer and in the dock.
function LaneField({ index, field, ...control }: { index: number; field: 'vol' | 'pan' } & Pick<ControlProps, 'label' | 'min' | 'max' | 'rest' | 'text' | 'curve'>) {
  const value = useStudioSelector(({ project }) => project?.tracks[index]?.[field] ?? 0);
  return <ValueField id={field + index} value={value} step={.01} {...control}
    onPreview={value => actions.previewLane(index, field, value)} onCommit={value => actions.adjustLane(index, field, value)}/>;
}

// The head of a track: its name on a block of its colour, then the mixer.
export function TrackLabel({ lane, index, recording, curve }: { lane: Lane; index: number; recording: boolean; curve: boolean }) {
  const { track, selected, audible, effects, instrument, icon, armed } = lane;
  const options = () => actions.laneOptions(index);
  const lockTitle = tr("Захист від продюсера і редагування");
  const audio = track.inst === 'audio', removable = index >= 7;
  const removeTitle = removable ? tr("Видалити доріжку") : tr("Очистити доріжку");
  return <div className={'label' + (selected ? ' sel' : '') + (audible ? '' : ' quiet')} onContextMenu={e => { e.preventDefault(); options(); }}>
    <button className="trackPick" title={track.name} onClick={() => actions.focusLane(index)} onDoubleClick={options}>
      <StudioIcon name={icon} size={15}/>
      <span className="laneTitle">{track.name}</span><small>{instrument}</small>
    </button>
    <div className="laneMix">
      <TrackSwitches track={track} index={index}/>
      {audio && <button className={armed ? 'armTrack on' : 'armTrack'}
        title={tr("Запис на цю доріжку")} aria-label={tr("Запис на цю доріжку")} aria-pressed={armed}
        disabled={track.lock || recording} onClick={() => actions.armLane(index)}><StudioIcon name="rec" size={12}/></button>}
      <LaneField index={index} field="vol" label={tr("Гучність ·") + ' ' + track.name} min={0} max={1.35} rest={.7} text={actions.decibels}/>
      <LaneField index={index} field="pan" label={tr("Панорама ·") + ' ' + track.name} min={-1} max={1} rest={0} text={panText} curve={panMoves(track)}/>
      <button className={effects.length ? 'fxCapsule on' : 'fxCapsule'} title={effects.join(', ') || tr("Ефекти")}
        onClick={() => actions.laneEffects(index, true)}>FX{effects.length > 0 && <b>{effects.length}</b>}</button>
    </div>
    <div className="laneTools">
      <button className={track.lock ? 'laneLock on' : 'laneLock'} title={lockTitle} aria-label={lockTitle}
        aria-pressed={!!track.lock} onClick={() => actions.flip(index, 'lock')}><StudioIcon name={track.lock ? 'lock' : 'open'} size={14}/></button>
      <button className={curve ? 'laneCurve on' : 'laneCurve'} title={tr("Автоматизація")} aria-label={tr("Автоматизація")}
        aria-pressed={curve} onClick={() => { if (!selected) actions.focusLane(index); if (selected || !curveOpen()) actions.toggleCurve(); }}>
        <StudioIcon name="activity" size={14}/></button>
      <button className="laneRemove" title={removeTitle} aria-label={removeTitle}
        onClick={() => actions.removeLane(index)}><StudioIcon name="trash" size={14}/></button>
    </div>
    <div className="tinyLevel"><i id={'meter' + index}/><u/></div>
  </div>;
}
