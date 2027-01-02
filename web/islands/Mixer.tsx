import { useRef, type CSSProperties } from 'react';
import { StudioIcon } from '../StudioIcon';
import { nativeChange } from '../nativeChange';
import { ValueField } from '../Knob';
import { TrackSwitches, panMoves, panText } from './TrackLabel';
import { studio, useStudioSelector } from '../studio';
import { meterPlace } from '../../src/core/level-meter.ts';
import type { Track } from '../../src/core/project.d.ts';

const { actions, tr } = studio;

// The numbers beside a meter stand where the meter shows that many dB below 0.
const meterNumbers = <div className="meterScale mono" aria-hidden="true">
  {[0, 6, 12, 24, 48].map(below => <span key={below} style={{ top: (1 - meterPlace(10 ** (-below / 20))) * 100 + '%' }}>{below}</span>)}
</div>;

const working = ({ rack }: { rack: { on?: boolean }[] }) => rack.filter(effect => effect.on).length;

function Channel({ index, track, volume, effects, color, quiet }: {
  index: number;
  track?: Track;
  volume: number;
  effects: number;
  color: string;
  quiet?: boolean;
}) {
  const name = track?.name || tr("Майстер");
  const level = useRef<HTMLOutputElement>(null);
  const fader = useRef<HTMLInputElement>(null);
  // Preview the level on input. Commit once on the native change event.
  const change = nativeChange(raw => actions.adjust(index, 'vol', +raw), volume);
  const lockTitle = tr("Захист від продюсера і редагування");
  const fx = <button className={effects ? 'fxCapsule on' : 'fxCapsule'} title={tr("Ефекти")} aria-label={tr("Ефекти") + ' · ' + name}
    onClick={() => actions.effects(index)}>FX{effects > 0 && <b>{effects}</b>}</button>;
  return (
    <div className={track ? quiet ? 'channel quiet' : 'channel' : 'channel master'} style={{ '--c': color } as CSSProperties}>
      <b>{name}</b>
      {track ? <div className="laneMix">
        <ValueField label={tr("Панорама ·") + ' ' + name} value={track.pan} min={-1} max={1} step={.01} rest={0} text={panText} curve={panMoves(track)}
          onPreview={value => actions.previewLane(index, 'pan', value)} onCommit={value => actions.adjust(index, 'pan', value)}/>
        {fx}
      </div> : <div className="laneMix">
        <button className="masterCurve" title={tr("Криві гучності й панорами виходу")}
          onClick={() => actions.openAutomation(-1, 'vol')}>{tr("Автоматизація")}</button>
        {fx}
      </div>}
      <div className="fader">
        <input type="range" min="0" max="1.35" step=".01" defaultValue={volume}
          ref={node => { fader.current = node; return change(node); }} aria-label={tr("Гучність ·") + " " + name}
          onInput={event => {
            if (level.current) level.current.textContent = actions.decibels(event.currentTarget.valueAsNumber);
          }} />
        <div className="tinyLevel"><i id={'mixLevel' + index} /><u /></div>
        {meterNumbers}
      </div>
      {/* A drag writes this text directly, so React must not own it. */}
      <output className="mono" ref={node => {
        level.current = node;
        if (node && fader.current !== document.activeElement) node.textContent = actions.decibels(volume);
      }} />
      {track && <div className="laneMix">
        <TrackSwitches track={track} index={index}/>
        <button title={lockTitle} aria-label={lockTitle} aria-pressed={!!track.lock} className={track.lock ? 'laneLock on' : 'laneLock'}
          onClick={() => actions.flip(index, 'lock')}><StudioIcon name={track.lock ? 'lock' : 'open'} size={12}/></button>
      </div>}
    </div>
  );
}

export function Mixer() {
  const { project, colors } = useStudioSelector(
    snapshot => ({ project: snapshot.project, colors: snapshot.colors }),
    snapshot => `${snapshot.rev}:${snapshot.project?.id ?? ''}`,
  );
  if (!project) return null;
  const solo = project.tracks.some(track => track.solo);
  return <div id="mix">
      {project.tracks.map((track, i) => <Channel key={i} index={i} track={track}
        volume={track.vol} effects={working(track)} color={colors[track.kind]} quiet={track.mute || solo && !track.solo} />)}
      <div className="mixOut">
        <Channel index={-1} volume={project.master.vol} effects={working(project.master)} color="var(--ac)" />
        <button className="primary" id="masteringBtn" onClick={() => actions.openMixMaster()}
          title={project.master.processing?.enabled ? tr("Мастеринг · УВІМК.") : undefined}>{tr("Мікс і майстер")}</button>
      </div>
    </div>;
}
