import type { CSSProperties, MouseEvent, ReactElement } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { AutomationParam } from '../automation';
import { AutomationLane } from './AutomationLane';
import type { Lane, TimelineView } from '../timeline';
import { TrackLabel } from './TrackLabel';
import { position } from './TimelineRuler';

const { actions, tr } = studio;

function fraction(e: MouseEvent<HTMLElement>) {
  return e.detail ? Math.max(0, Math.min(.9999, e.nativeEvent.offsetX / e.currentTarget.clientWidth)) : 0;
}

// A rectangle with corners of radius 1, drawn from the end of its top left corner.
// Many notes have the same length, so the last shape is used again.
let shapeKey = '', shape = '';
function noteShape(width: number, height: number) {
  const key = width + '/' + height;
  if (key === shapeKey) return shape;
  const r = Math.min(1, width / 2).toFixed(2), flat = Math.max(0, width - 2).toFixed(2), side = (height - 2).toFixed(1);
  const corner = `a${r} 1 0 0 1 `;
  shapeKey = key;
  return shape = `h${flat}${corner}${r} 1v${side}${corner}-${r} 1h-${flat}${corner}-${r} -1v-${side}${corner}${r} -1z`;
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

function drawPreview({ notes, start, end, drum }: Preview) {
  let lo = 127, hi = 0;
  for (const note of notes) { lo = Math.min(lo, note.n); hi = Math.max(hi, note.n); }
  // One path for many notes of similar force. An element for every note made each edit of a large project slow.
  // Notes that overlap go to different paths (layers), because inside one path they would not add up to a stronger color.
  const forces = new Map<number, { path: string; ends: Float32Array }[]>(), height = drum ? 4 : 3.3;
  const near = hi === lo ? 0 : Math.ceil(height * (hi - lo) / 28) - 1;
  for (const { s, n, d, v } of notes) {
    const force = Math.round(Math.min(.95, .47 + v) * 20) / 20;
    const x = 160 * (s - start) / (end - start), y = hi === lo ? 16 : 2 + 28 * (hi - n) / (hi - lo);
    const width = Math.max(1.7, 160 * Math.min(drum ? .65 : d, end - s) / (end - start) - .5);
    let layers = forces.get(force);
    if (!layers) forces.set(force, layers = []);
    let layer = layers.find(({ ends }) => {
      for (let k = Math.max(lo, n - near); k <= Math.min(hi, n + near); k++) if (ends[k] > x) return false;
      return true;
    });
    if (!layer) {
      if (layers.length < MOST_LAYERS) layers.push(layer = { path: '', ends: new Float32Array(128) });
      else layer = layers[MOST_LAYERS - 1];
    }
    layer.ends[n] = Math.max(layer.ends[n], x + width);
    layer.path += `M${Math.round(100 * (x + Math.min(1, width / 2))) / 100} ${Math.round(100 * y) / 100}` + noteShape(width, height);
  }
  return <svg viewBox="0 0 160 36" preserveAspectRatio="none">
    {Array.from(forces, ([force, layers]) => layers.map(({ path }, i) =>
      <path key={force + '/' + i} opacity={force} d={path} fill="currentColor"/>))}
  </svg>;
}

// The small icon is drawn by CSS, so that a picture of the notes stays the only one in a clip.
function ClipHead({ name, detail }: { name: string; detail?: string }) {
  return <span className="clipHead"><i/><b>{name}</b>{detail && <small>{detail}</small>}</span>;
}

function AudioPreview({ name, note, view }: { name: string; note: Lane['track']['notes'][number]; view: TimelineView }) {
  const [path, setPath] = useState<string | null>();
  useEffect(() => {
    let active = true;
    actions.timelineWave(note).then(value => { if (active) setPath(value); });
    return () => { active = false; };
  }, [note, view]); // An edit changes the note in place, so read the wave again for every new view.
  if (path === null) return tr("Немає запису");
  return <><ClipHead name={name}/>{path && <svg viewBox="0 0 180 40" preserveAspectRatio="none">
    <path stroke="currentColor" strokeWidth="1.04" d={path}/>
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
    return track.notes.map(({ s, d, src }, j) =>
      <button key={j} style={{ ...position(s / 16, d / 16, total), cursor }}
        data-wave={src} data-index={j}
        {...events(j, clipIndex === j, !!track.notes[j].muted, x => Math.floor((s + d * x) / 16))}>
        <AudioPreview name={sounds[j]} note={track.notes[j]} view={view}/>
        {track.notes[j].cross && <span className="crossfade" style={{ width: cross(s, d) * 100 + '%' }}/>}</button>);
  }
  return regions.map(({ start, bars }, j) => {
    const a = start * 16, b = a + bars * 16;
    const notes = track.notes.filter(n => n.s >= a && n.s < b);
    const label = track.name + ' · ' + (start + 1) + '–' + (start + bars);
    return <button key={start} data-index={j}
      style={{ ...position(start, bars, total), cursor }} title={label + ' · ' + notes.length + tr(" нот")}
      {...events(j, bar >= start && bar < start + bars, notes.length > 0 && notes.every(n => !!n.muted),
        x => start + Math.floor(x * bars))}>
      <ClipHead name={track.name} detail={lane.instrument}/>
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

export function TimelineTracks({ view }: { view: TimelineView }) {
  return view.lanes.map((lane, index) =>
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
      </div>
    </div>
    {lane.selected && view.curve && <CurveRow index={index} param={view.curve} name={lane.track.name}/>}</Fragment>);
}
