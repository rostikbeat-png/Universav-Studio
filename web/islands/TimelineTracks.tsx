import type { CSSProperties, MouseEvent } from 'react';
import { useEffect, useState } from 'react';
import { bridge } from '../bridge';
import { StudioIcon } from '../StudioIcon';
import type { Lane, TimelineView } from '../timeline';
import { TrackLabel } from './TrackLabel';
import { position } from './TimelineRuler';

const { actions, tr } = bridge;

function fraction(e: MouseEvent<HTMLElement>) {
  return e.detail ? Math.max(0, Math.min(.9999, e.nativeEvent.offsetX / e.currentTarget.clientWidth)) : 0;
}

function MidiPreview({ notes, start, end, drum }: {
  notes: Lane['track']['notes']; start: number; end: number; drum: boolean;
}) {
  let lo = 127, hi = 0;
  for (const note of notes) { lo = Math.min(lo, note.n); hi = Math.max(hi, note.n); }
  return <svg viewBox="0 0 160 36" preserveAspectRatio="none">
    {notes.map(({ s, n, d, v }, i) => <rect key={i} x={160 * (s - start) / (end - start)}
      y={hi === lo ? 16 : 2 + 28 * (hi - n) / (hi - lo)}
      width={Math.max(1.7, 160 * Math.min(drum ? .65 : d, end - s) / (end - start) - .5)}
      height={drum ? 4 : 3.3} rx={1} opacity={Math.min(.95, .47 + v)} fill="currentColor"/>)}
  </svg>;
}

function AudioPreview({ name, note }: { name: string; note: Lane['track']['notes'][number] }) {
  const [path, setPath] = useState<string | null>();
  useEffect(() => {
    let active = true;
    actions.timelineWave(note).then(value => { if (active) setPath(value); });
    return () => { active = false; };
  }, [note]);
  if (path === null) return tr("Немає запису");
  return <><span>{name}</span>{path && <svg viewBox="0 0 180 40" preserveAspectRatio="none">
    <path stroke="currentColor" strokeWidth=".76" d={path}/>
  </svg>}</>;
}

function stripBar(e: MouseEvent<HTMLButtonElement>, total: number) {
  const strip = e.currentTarget.parentElement!;
  return Math.floor((e.clientX - strip.getBoundingClientRect().left) * total / strip.clientWidth);
}

function Clips({ lane, index, view }: { lane: Lane; index: number; view: TimelineView }) {
  const { track, selected, audible, sounds, regions } = lane;
  const { total, bar, clipIndex } = view;
  function events(j: number, active: boolean, muted: boolean, at: (x: number) => number) {
    return {
      className: 'region' + (selected && active ? ' sel' : '') + (audible && !muted ? '' : ' off'),
      onClick(e: MouseEvent<HTMLButtonElement>) {
        if (view.mode) actions.clipAction(index, j, stripBar(e, total));
        else actions.focusLane(index, at(fraction(e)), track.inst === 'audio' ? j : 0);
      },
      onContextMenu(e: MouseEvent<HTMLButtonElement>) {
        if (view.mode) return;
        e.preventDefault();
        actions.focusLane(index, stripBar(e, total), j);
        actions.clipTools();
      },
      onPointerDown: view.mode ? undefined : (e: React.PointerEvent<HTMLButtonElement>) =>
        actions.moveClip(e, index, j),
    };
  }
  const cursor = view.mode ? (view.mode === 'mute' ? 'pointer' : 'crosshair') : undefined;
  if (track.inst === 'audio') {
    if (!track.notes.length) return <button className="arm ghost" onClick={() => {
      actions.focusLane(index);
      actions.recordTake();
    }}><StudioIcon name="mic" size={16}/><span>{tr("Записати дубль")}</span></button>;
    return track.notes.map(({ s, d, src }, j) =>
      <button key={j} style={{ ...position(s / 16, d / 16, total), cursor }}
        data-wave={src} data-index={j}
        {...events(j, clipIndex === j, !!track.notes[j].muted, x => Math.floor((s + d * x) / 16))}>
        <AudioPreview name={sounds[j]} note={track.notes[j]}/></button>);
  }
  return regions.map(({ start, bars }, j) => {
    const a = start * 16, b = a + bars * 16;
    const notes = track.notes.filter(n => n.s >= a && n.s < b);
    const label = track.name + ' · ' + (start + 1) + '–' + (start + bars);
    return <button key={start} data-index={j}
      style={{ ...position(start, bars, total), cursor }} title={label + ' · ' + notes.length + tr(" нот")}
      {...events(j, bar >= start && bar < start + bars, notes.length > 0 && notes.every(n => !!n.muted),
        x => start + Math.floor(x * bars))}>
      <span>{label}</span>
      {!!notes.length && <MidiPreview notes={notes} start={a} end={b} drum={track.inst === 'drum'}/>}
    </button>;
  });
}

export function TimelineTracks({ view }: { view: TimelineView }) {
  return view.lanes.map((lane, index) =>
    <div key={index} data-track={index} className="trackRow" style={{ '--c': lane.color } as CSSProperties}>
      <TrackLabel lane={lane} index={index} recording={view.recording}/>
      <div className={lane.selected ? 'strip selected' : 'strip'}
        onDragOver={e => { if (e.dataTransfer.types.includes('application/x-studio-sound')) e.preventDefault(); }}
        onDrop={e => {
          e.preventDefault();
          const strip = e.currentTarget;
          const bar = Math.floor((e.clientX - strip.getBoundingClientRect().left) * view.total / strip.clientWidth);
          actions.dropSound(index, bar, e.dataTransfer.getData('application/x-studio-sound'));
        }}
        onClick={e => {
          if (e.target === e.currentTarget) actions.focusLane(index, Math.floor(fraction(e) * view.total));
        }}>
        <Clips lane={lane} index={index} view={view}/>
      </div>
    </div>);
}
