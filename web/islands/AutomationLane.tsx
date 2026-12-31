import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { AutomationParam, AutomationPoint } from '../automation';
import { studio, useStudioSelector } from '../studio';

const { actions, tr } = studio;

interface Props {
  // Index of the track, -1 for the master.
  track: number;
  param: AutomationParam;
}
type Points = readonly AutomationPoint[];

const between = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const round = (n: number, step: number) => +(Math.round(n / step) * step).toFixed(4);
const barPlace = (s: number) => {
  const step = Math.floor(s + 1e-6);
  return [Math.floor(step / 16) + 1, Math.floor(step / 4) % 4 + 1, step % 4 + 1].join('.');
};

// The curve of one control over the whole song. It fills its parent, whose width must be the song.
export function AutomationLane(props: Props) {
  // Another control is another lane: an unfinished gesture must not move over to it.
  return <Lane key={props.track + '/' + props.param} {...props}/>;
}

function Lane({ track, param }: Props) {
  const view = useStudioSelector(() => actions.automationView(track, param), s => s.rev + '/' + s.language + '/' + s.bar);
  const [draft, setDraft] = useState<Points | null>(null);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  // The newest points, also between two events of one gesture.
  const now = useRef<Points>([]);
  const drag = useRef<{ index: number; moved: boolean; added: boolean; gone: boolean } | null>(null);
  const press = useRef({ time: 0, index: -1 });
  const focus = useRef<number | null>(null);
  const pending = useRef<Points | null>(null);

  useLayoutEffect(() => {
    if (focus.current === null) return;
    const target = focus.current < 0 ? box.current : box.current?.querySelector<HTMLElement>(`[data-point="${focus.current}"]`);
    focus.current = null;
    target?.focus({ preventScroll: true });
  });
  // The page can replace the lane while a key is still held down.
  useEffect(() => () => { if (pending.current) actions.setAutomation(track, param, pending.current); }, []);

  if (!view) return null;
  const { total, min, max, rest, locked, name, owner } = view;
  const points = draft ?? view.points;
  now.current = points;

  function change(next: Points) { now.current = next; setDraft(next); }
  function save(next: Points) {
    pending.current = null;
    setDraft(null);
    if (JSON.stringify(next) !== JSON.stringify(view!.points)) actions.setAutomation(track, param, next);
  }
  // A point stays between its neighbours.
  function move(index: number, s: number, v: number) {
    const list = [...now.current];
    list[index] = { s: between(s, list[index - 1]?.s ?? 0, list[index + 1]?.s ?? Math.max(total, list[index].s)), v: between(v, min, max) };
    change(list);
  }
  function remove(index: number) {
    const next = now.current.filter((_, i) => i !== index);
    setActive(-1);
    focus.current = next.length ? Math.min(index, next.length - 1) : -1;
    save(next);
  }
  function add(s: number, v: number) {
    const index = now.current.findIndex(p => p.s > s), at = index < 0 ? now.current.length : index;
    change([...now.current.slice(0, at), { s, v }, ...now.current.slice(at)]);
    focus.current = at;
    setActive(at);
    return at;
  }
  function read(e: PointerEvent) {
    const r = box.current!.getBoundingClientRect(), snap = e.altKey ? .01 : view!.snap;
    return {
      s: between(round((e.clientX - r.left) / r.width * total, snap), 0, total),
      v: between(round(max - (e.clientY - r.top) / r.height * (max - min), (max - min) / 200), min, max),
    };
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button || locked || drag.current) return;
    // A clip or a strip below the lane must not start its own gesture.
    e.stopPropagation();
    const found = (e.target as Element).closest('[data-point]');
    let index = found ? +found.getAttribute('data-point')! : -1;
    // The point goes when the button is released: without its target the browser would move the focus to the page.
    const added = index < 0, gone = !added && press.current.index === index && e.timeStamp - press.current.time < 350;
    if (added) {
      const p = read(e);
      index = add(p.s, p.v);
    } else {
      focus.current = index;
      setActive(index);
      change([...now.current]);
    }
    // Only a point that was there before the first press goes with a double click.
    press.current = { time: e.timeStamp, index: added || gone ? -1 : index };
    drag.current = { index, moved: false, added, gone };
    box.current!.setPointerCapture(e.pointerId);
  }
  function drags(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || drag.current.gone) return;
    const { s, v } = read(e), p = now.current[drag.current.index];
    // A click with a trembling hand is not a move.
    if (!drag.current.moved && !drag.current.added) {
      const r = box.current!.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - p.s / total * r.width, e.clientY - r.top - (max - p.v) / (max - min) * r.height) < 8) return;
    }
    drag.current.moved = true;
    move(drag.current.index, s, v);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.gone) return remove(d.index);
    if (d.moved) press.current.index = -1;
    if (d.moved || d.added) save(now.current); else setDraft(null);
  }
  function cancel() {
    drag.current = null;
    setActive(-1);
    setDraft(null);
  }

  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (locked) return;
    const found = (e.target as Element).closest('[data-point]');
    if (!found) {
      if (e.key !== 'Enter') return;
      const s = view!.cursor, at = points.findIndex(p => p.s >= s);
      const a = points[at < 0 ? points.length - 1 : Math.max(0, at - 1)], b = points[at < 0 ? points.length - 1 : at];
      const v = !points.length ? rest : b.s === a.s || at === 0 ? b.v : a.v + (b.v - a.v) * (s - a.s) / (b.s - a.s);
      add(s, between(v, min, max));
      save(now.current);
    } else {
      const index = +found.getAttribute('data-point')!, p = now.current[index], step = (max - min) / (e.shiftKey ? 10 : 100);
      const side = view!.snap;
      if (e.key === 'Delete' || e.key === 'Backspace') remove(index);
      else if (e.key === 'ArrowUp') move(index, p.s, round(p.v + step, step / 10));
      else if (e.key === 'ArrowDown') move(index, p.s, round(p.v - step, step / 10));
      else if (e.key === 'ArrowLeft') move(index, p.s - side, p.v);
      else if (e.key === 'ArrowRight') move(index, p.s + side, p.v);
      else if (e.key === 'Escape') { pending.current = null; setDraft(null); return; }
      else return;
      if (e.key.startsWith('Arrow')) pending.current = now.current;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  // Held arrow keys are one step of undo.
  function release() { if (pending.current) save(pending.current); }

  const x = (s: number) => s / total * 100, y = (v: number) => (max - v) / (max - min) * 100;
  const shown = points.length ? points : [{ s: 0, v: rest }];
  const path = 'M0 ' + y(shown[0].v) + shown.map(p => `L${x(p.s)} ${y(p.v)}`).join('') + 'H100';
  const text = (p: AutomationPoint) => barPlace(p.s) + ' · ' + actions.automationText(track, param, p.v);
  const at = points[active];
  return <div className={'au-lane' + (locked ? ' au-locked' : '')}>
    <div className="au-box" ref={box} role="group" tabIndex={0}
      aria-label={tr("Крива") + ' · ' + name + ' · ' + owner + '. ' + (locked ? tr("Доріжку заблоковано") : tr("Enter додає точку на вибраному такті"))}
      onPointerDown={down} onPointerMove={drags} onPointerUp={up} onPointerCancel={cancel}
      onMouseDown={e => e.preventDefault()} onClick={e => e.stopPropagation()} onKeyDown={key} onKeyUp={release} onBlur={release}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {points.length > 0 && <path className="au-fill" d={path + 'V100H0Z'}/>}
        <path className={points.length ? 'au-line' : 'au-line au-rest'} d={path}/>
      </svg>
      {points.map((p, i) => p.s <= total && <button key={i} type="button" data-point={i} className="au-point" disabled={locked}
        style={{ left: x(p.s) + '%', top: y(p.v) + '%' }} aria-label={text(p)}
        onPointerEnter={() => { if (!drag.current) setActive(i); }}
        onPointerLeave={e => { if (!drag.current && document.activeElement !== e.currentTarget) setActive(-1); }}
        onFocus={() => setActive(i)} onBlur={() => { if (!drag.current) setActive(-1); }}/>)}
      {at && <span aria-hidden="true" className={'au-tip' + (y(at.v) < 50 ? ' au-below' : '') + (x(at.s) > 85 ? ' au-left' : x(at.s) < 5 ? ' au-right' : '')}
        style={{ left: x(at.s) + '%', top: y(at.v) + '%' }}>{text(at)}</span>}
    </div>
  </div>;
}

// The lane with a choice of controls, in a dialog. The master has no clips in the timeline, this is its place.
export function AutomationPanel() {
  const { track, param } = actions.automationDialog();
  const params = useStudioSelector(() => actions.automationParams(track), s => s.rev + '/' + s.language);
  const { sections, total } = useStudioSelector(() => actions.rulerView(), s => s.rev + '/' + s.language);
  const used = params.find(p => p.param === param)?.used;
  return <div className="au-panel">
    <div className="row">{params.map(p =>
      <button key={p.param} aria-pressed={p.param === param} className={p.param === param ? 'on' : 'ghost'}
        onClick={() => actions.chooseAutomation(p.param)}>{p.name}{p.used && <i className="au-used" title={tr("Є крива")}/>}</button>)}</div>
    <div className="au-scroll" tabIndex={0} role="region" aria-label={tr("Такти")}>
      <div style={{ minWidth: Math.max(600, total * 12) + 'px' }}>
        <div className="au-bars">{sections.map(z =>
          <span key={z.start} style={{ width: z.bars / total * 100 + '%' }}>{z.start + 1} · {z.label}</span>)}</div>
        <AutomationLane track={track} param={param}/>
      </div>
    </div>
    <p className="mutedText">{tr("Клік додає точку, перетягування рухає її, подвійний клік або Delete видаляє. Alt вимикає сітку.")}</p>
    <div className="row"><button disabled={!used} onClick={() => actions.setAutomation(track, param, [])}>{tr("Прибрати криву")}</button></div>
  </div>;
}
