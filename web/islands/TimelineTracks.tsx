import type { CSSProperties, MouseEvent, ReactElement } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { AutomationParam } from '../automation';
import { AutomationLane } from './AutomationLane';
import type { Ghost, Lane, TimelineView } from '../timeline';
import { TrackLabel } from './TrackLabel';
import { position } from './TimelineRuler';
import type { WavePicture } from '../../src/core/wave-shape.ts';

const { actions, tr } = studio;

function fraction(e: MouseEvent<HTMLElement>) {
  return e.detail ? Math.max(0, Math.min(.9999, e.nativeEvent.offsetX / e.currentTarget.clientWidth)) : 0;
}

const MOST_LAYERS = 8;

interface Preview { notes: Lane['track']['notes']; start: number; end: number; drum: boolean }

// The numbers a preview was drawn from. Notes change in place, so their objects cannot tell what is new.
function numbersOf({ notes, start, end, drum }: Preview) {
  const numbers = new Float64Array(3 + notes.length * 4);
  numbers.set([start, end, +drum]);
  notes.forEach(({ s, n, d, v }, i) => numbers.set([s, n, d, v], 3 + i * 4));
  return numbers;
}
function sameNumbers(old: Float64Array, { notes, start, end, drum }: Preview) {
  if (old.length !== 3 + notes.length * 4 || old[0] !== start || old[1] !== end || old[2] !== +drum) return false;
  let at = 3;
  for (const note of notes)
    if (old[at++] !== note.s || old[at++] !== note.n || old[at++] !== note.d || old[at++] !== note.v) return false;
  return true;
}

// An edit changes one track. Drawing the clips of all the others again was the slowest part in a large project.
export function MidiPreview(preview: Preview) {
  const last = useRef<{ numbers: Float64Array; svg: ReactElement }>(null);
  if (!last.current || !sameNumbers(last.current.numbers, preview))
    last.current = { numbers: numbersOf(preview), svg: drawPreview(preview) };
  return last.current.svg;
}

const short = (value: number) => Math.round(1000 * value) / 1000;

// Notes are flat bars. A melody keeps the distances between its pitches, a beat has a row for every sound.
function drawPreview({ notes, start, end, drum }: Preview) {
  const pitches = [...new Set(notes.map(note => note.n))].sort((a, b) => b - a), row = new Uint8Array(128);
  pitches.forEach((n, i) => { row[n] = drum ? i : pitches[0] - n; });
  const used = row[pitches[pitches.length - 1]] + 1, step = 32 / Math.max(drum ? 4 : 10, used);
  const height = short(Math.max(.9, Math.min(2.2, step * .8))), top = 18 - step * used / 2 + (step - height) / 2;
  // One path for many notes of similar force. An element for every note made each edit of a large project slow.
  // Notes that overlap go to different paths (layers), because inside one path they would not add up to a stronger color.
  const forces = new Map<number, { path: string; ends: Float32Array }[]>();
  const near = Math.ceil(height / step) - 1, unit = 160 / (end - start);
  for (const { s, n, d, v } of notes) {
    const force = Math.round(Math.min(1, .5 + v) * 20) / 20, at = row[n];
    // A small gap keeps repeated notes apart. A hit of a drum has no length of its own.
    const x = short(unit * (s - start)), width = short(unit * Math.min(end - s, drum ? .75 : Math.max(.6, d - .12)));
    let layers = forces.get(force);
    if (!layers) forces.set(force, layers = []);
    let layer = layers.find(({ ends }) => {
      for (let k = Math.max(0, at - near); k <= Math.min(127, at + near); k++) if (ends[k] > x) return false;
      return true;
    });
    if (!layer) {
      if (layers.length < MOST_LAYERS) layers.push(layer = { path: '', ends: new Float32Array(128) });
      else layer = layers[MOST_LAYERS - 1];
    }
    layer.ends[at] = Math.max(layer.ends[at], x + width);
    layer.path += `M${x} ${short(top + step * at)}h${width}v${height}h-${width}z`;
  }
  return <svg viewBox="0 0 160 36" preserveAspectRatio="none">
    {Array.from(forces, ([force, layers]) => layers.map(({ path }, i) =>
      <path key={force + '/' + i} opacity={force} d={path} fill="currentColor"/>))}
  </svg>;
}

function AudioPreview({ name, note, index, view }: { name?: string; note: Lane['track']['notes'][number]; index: number; view: TimelineView }) {
  const head = useRef<HTMLSpanElement>(null);
  const [picture, setPicture] = useState<WavePicture | null>();
  useEffect(() => {
    let active = true;
    actions.timelineWave(note, index, head.current!.parentElement!.clientWidth * devicePixelRatio).then(value => { if (active) setPicture(value); });
    return () => { active = false; };
  }, [note, index, view]); // An edit changes the note in place, so ask for the picture again for every new view.
  return <><span ref={head} className="clipHead">{picture === null ? tr("Немає запису") : name?.replace(/\.(wav|mp3|ogg|flac|m4a|mp4|webm|mov)$/i, '')}</span>
    {picture && <svg viewBox={picture.box} preserveAspectRatio="none">
      {picture.fades.map(({ shade }, i) => <path key={'shade' + i} d={shade} opacity=".38"/>)}
      {picture.wave.map((d, i) => <path key={i} d={d} fill="currentColor"/>)}
      {picture.fades.map(({ curve }, i) => <path key={'curve' + i} d={curve} fill="none" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>)}
    </svg>}</>;
}

function stripBar(e: MouseEvent<HTMLButtonElement>, total: number) {
  const strip = e.currentTarget.parentElement!;
  return Math.floor((e.clientX - strip.getBoundingClientRect().left) * total / strip.clientWidth);
}

function Clips({ lane, index, view }: { lane: Lane; index: number; view: TimelineView }) {
  const { track, selected, audible, sounds, regions } = lane;
  const { total, bar, clipIndex } = view;
  function events(j: number, active: boolean, muted: boolean, at: (x: number) => number, cross = 0) {
    return {
      className: 'region' + (selected && active ? ' sel' : '') + (audible && !muted ? '' : ' off') + (cross ? ' cross' : ''),
      onClick(e: MouseEvent<HTMLButtonElement>) {
        if (view.mode) actions.clipAction(index, j, stripBar(e, total));
        else actions.openClip(index, at(fraction(e)), track.inst === 'audio' ? j : 0);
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
    // How much of a clip fades in over the end of the one before it.
    const cross = (s: number, d: number) => Math.max(0, ...track.notes.map(n => n.s < s && n.s + n.d < s + d ? (n.s + n.d - s) / d : 0));
    return track.notes.map((note, j) => {
      const { s, d, src } = note, over = note.cross ? cross(s, d) : 0;
      return <button key={j} style={{ ...position(s / 16, d / 16, total), cursor, ...over && { '--cross': over * 100 + '%' } } as CSSProperties}
        data-wave={src} data-index={j}
        {...events(j, clipIndex === j, !!note.muted, x => Math.floor((s + d * x) / 16), over)}>
        <AudioPreview name={sounds[j]} note={note} index={index} view={view}/></button>;
    });
  }
  return regions.map(({ start, bars }, j) => {
    const a = start * 16, b = a + bars * 16;
    const notes = track.notes.filter(n => n.s >= a && n.s < b);
    const label = track.name + ' · ' + (start + 1) + '–' + (start + bars);
    return <button key={start} data-index={j}
      style={{ ...position(start, bars, total), cursor }} title={label + ' · ' + notes.length + tr(" нот")}
      {...events(j, bar >= start && bar < start + bars, notes.length > 0 && notes.every(n => !!n.muted),
        x => start + Math.floor(x * bars))}>
      <span className="clipHead">{track.name}</span>
      {!!notes.length && <MidiPreview notes={notes} start={a} end={b} drum={track.inst === 'drum'}/>}
    </button>;
  });
}

function CurveRow({ index, param, name }: { index: number; param: AutomationParam; name: string }) {
  const params = actions.automationParams(index);
  // The effect of another track can be missing here.
  const shown = params.some(p => p.param === param) ? param : 'vol';
  return <div className="trackRow curveRow">
    <div className="label">
      <select aria-label={tr("Автоматизація") + ' · ' + name} value={shown} onChange={e => actions.showCurve(e.target.value as AutomationParam)}>
        {params.map(p => <option key={p.param} value={p.param}>{(p.used ? '● ' : '') + p.name}</option>)}
      </select>
      <IconButton name="trash" label={tr("Прибрати криву")} disabled={!params.some(p => p.param === shown && p.used)}
        onClick={() => actions.setAutomation(index, shown, [])}/>
      <IconButton name="close" label={tr("Закрити")} onClick={actions.toggleCurve}/>
    </div>
    <div className="strip"><AutomationLane track={index} param={shown}/></div>
  </div>;
}

// What the producer offers, while it is heard. The card in the chat tells the same to a screen reader.
function GhostClip({ ghost: { start, bars, name, notes, drum }, total }: { ghost: Ghost; total: number }) {
  return <div className="ghostClip" aria-hidden="true" style={position(start, bars, total)}>
    <span className="clipHead">{tr("Приміряю") + ' · ' + name}</span>
    <MidiPreview notes={notes} start={start * 16} end={(start + bars) * 16} drum={drum}/>
  </div>;
}
function GhostRow({ ghost, total }: { ghost: Ghost; total: number }) {
  return <div className="trackRow ghostRow" aria-hidden="true" style={{ '--c': ghost.color } as CSSProperties}>
    <div className="label"><StudioIcon name={ghost.icon} size={15}/><span>{ghost.title}</span><small>{tr("Приміряю")}</small></div>
    <div className="strip"><GhostClip ghost={ghost} total={total}/></div>
  </div>;
}

export function TimelineTracks({ view }: { view: TimelineView }) {
  const { ghost } = view;
  return <>{view.lanes.map((lane, index) =>
    <Fragment key={index}><div data-track={index} className="trackRow" style={{ '--c': lane.color } as CSSProperties}>
      <TrackLabel lane={lane} index={index} recording={view.recording} curve={lane.selected && !!view.curve}/>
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
        }}
        onDoubleClick={e => {
          if (e.target === e.currentTarget && lane.track.inst !== 'audio') actions.emptyRegion();
        }}>
        <Clips lane={lane} index={index} view={view}/>
        {ghost?.track === index && <GhostClip ghost={ghost} total={view.total}/>}
      </div>
    </div>
    {lane.selected && view.curve && <CurveRow index={index} param={view.curve} name={lane.track.name}/>}</Fragment>)}
    {ghost?.track === view.lanes.length && <GhostRow ghost={ghost} total={view.total}/>}</>;
}
