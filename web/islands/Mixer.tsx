import { useRef, type CSSProperties } from 'react';
import { StudioIcon } from '../StudioIcon';
import { nativeChange } from '../nativeChange';
import { studio, useStudioSelector } from '../studio';
import type { Track } from '../../src/core/project.d.ts';

const { actions, tr } = studio;

// Preview the level on input. Commit once on the native change event.
function slider(index: number, field: 'vol' | 'pan', value: number) {
  return nativeChange(raw => actions.adjust(index, field, +raw), value);
}

function Channel({ index, track, volume, color }: {
  index: number;
  track?: Track;
  volume: number;
  color: string;
}) {
  const name = track?.name || tr("Майстер");
  const level = useRef<HTMLOutputElement>(null);
  const fader = useRef<HTMLInputElement>(null);
  const change = slider(index, 'vol', volume);
  const moving = !!track?.curves?.pan?.length;
  const lockTitle = tr("Захист від продюсера і редагування");
  return (
    <div className={track ? "channel" : "channel master"} style={{ '--c': color } as CSSProperties}>
      <b>{name}</b>
      {track ? (
        <input type="range" min="-1" max="1" step=".01" defaultValue={track.pan}
          ref={slider(index, 'pan', track.pan)} className={moving ? 'byCurve' : undefined}
          title={moving ? tr("Панорамою керує крива автоматизації") : tr("Панорама")} aria-label={tr("Панорама ·") + " " + name}
          onDoubleClick={event => {
            event.currentTarget.value = '0';
            actions.adjust(index, 'pan', 0);
          }} />
      ) : <button className="masterCurve" title={tr("Криві гучності й панорами виходу")}
        onClick={() => actions.openAutomation(-1, 'vol')}><StudioIcon name="activity" size={14}/>{tr("Автоматизація")}</button>}
      <div className="fader">
        <input type="range" min="0" max="1.35" step=".01" defaultValue={volume}
          ref={node => { fader.current = node; return change(node); }} aria-label={tr("Гучність ·") + " " + name}
          onInput={event => {
            if (level.current) level.current.textContent = actions.decibels(event.currentTarget.valueAsNumber);
          }} />
        <div className="tinyLevel"><i id={'mixLevel' + index} /></div>
      </div>
      {/* A drag writes this text directly, so React must not own it. */}
      <output className="mono" ref={node => {
        level.current = node;
        if (node && fader.current !== document.activeElement) node.textContent = actions.decibels(volume);
      }} />
      <div className="flex laneActions">
        {track ? <>
          <button title={tr("Вимкнути звук")} className={track.mute ? "tiny muted" : "tiny"}
            onClick={() => actions.flip(index, 'mute')}>M</button>
          <button title={tr("Соло")} className={track.solo ? "tiny solo" : "tiny"}
            onClick={() => actions.flip(index, 'solo')}>S</button>
          <button title={lockTitle} aria-label={lockTitle} className={track.lock ? "square tiny on" : "square tiny"}
            onClick={() => actions.flip(index, 'lock')}><StudioIcon name={track.lock ? 'lock' : 'open'} /></button>
        </> : tr("Стерео")}
      </div>
      <button className="fxBtn" onClick={() => actions.effects(index)}>
        <StudioIcon name="mix" /><span>{tr("Ефекти")}</span>
      </button>
    </div>
  );
}

export function Mixer() {
  const { project, colors } = useStudioSelector(
    snapshot => ({ project: snapshot.project, colors: snapshot.colors }),
    snapshot => `${snapshot.rev}:${snapshot.project?.id ?? ''}`,
  );
  if (!project) return null;
  return <div id="mix">
      {project.tracks.map((track, i) => <Channel key={i} index={i} track={track}
        volume={track.vol} color={colors[track.kind] || '#b9a1ff'} />)}
      <div className="mixOut">
        <Channel index={-1} volume={project.master.vol} color="#b9a1ff" />
        <button className="primary" id="masteringBtn" onClick={() => actions.openMixMaster()}
          title={project.master.processing?.enabled ? tr("Мастеринг · УВІМК.") : undefined}>{tr("Мікс і майстер")}</button>
      </div>
    </div>;
}
