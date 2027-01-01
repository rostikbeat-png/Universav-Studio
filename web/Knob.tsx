import { useLayoutEffect, useRef } from 'react';
import { nativeChange } from './nativeChange';

export interface ControlProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  // The value of a double click. The arc or the bar starts there when it is the middle of the range, for example for a pan.
  rest: number;
  text: (value: number) => string;
  // Shown when a curve moves this control, so the control has no effect.
  curve?: string;
  onPreview?: (value: number) => void;
  onCommit: (value: number) => void;
}
interface KnobProps extends ControlProps { caption?: string; size?: number }

const SWEEP = 270;

// A picture over a native range input: the keyboard, screen readers and one change event per gesture stay as with a slider.
// `draw` gets the place of the value and the place where its arc or bar starts, both from 0 to 1, and the value in words.
function useControl({ id, label, value, min, max, step, rest, text, curve, onPreview, onCommit }: ControlProps,
  draw: (at: number, start: number, words: string) => void) {
  const input = useRef<HTMLInputElement>(null), held = useRef(false), painted = useRef('');
  const part = (v: number) => (v - min) / (max - min);
  const start = part(rest) === .5 ? .5 : 0;
  function paint() {
    const node = input.current!, at = part(node.valueAsNumber), words = text(node.valueAsNumber), title = curve || label + ' · ' + words;
    // Every edit refreshes the controls of all tracks. Writing the same words again would lay out the page once more.
    const place = at + '|' + start;
    if (painted.current === place && node.title === title && node.getAttribute('aria-valuetext') === words) return;
    painted.current = place;
    draw(at, start, words);
    node.title = node.parentElement!.title = title;
    node.setAttribute('aria-valuetext', words);
  }
  function put(next: number) {
    input.current!.value = String(next);
    paint();
    onPreview?.(input.current!.valueAsNumber);
  }
  // The input keeps its own value, so set it again on every refresh, but not under the finger.
  useLayoutEffect(() => {
    if (!held.current) input.current!.value = String(value);
    paint();
  });
  const save = () => input.current!.dispatchEvent(new Event('change', { bubbles: true }));
  const change = nativeChange(raw => onCommit(+raw));
  const range = <input ref={node => { input.current = node; return change(node); }} id={id} type="range"
    min={min} max={max} step={step} defaultValue={value} aria-label={label}
    onInput={() => { paint(); onPreview?.(input.current!.valueAsNumber); }}/>;
  return { range, gestures: {
    onDoubleClick() { put(rest); save(); },
    onPointerDown(event: React.PointerEvent<HTMLElement>) {
      if (event.button) return;
      event.preventDefault();
      const host = event.currentTarget, from = input.current!.valueAsNumber, y = event.clientY, x = event.clientX;
      let moved = false;
      input.current!.focus({ preventScroll: true });
      host.setPointerCapture(event.pointerId);
      held.current = true;
      const release = () => { held.current = false; host.onpointermove = host.onpointerup = host.onpointercancel = null; };
      host.onpointermove = e => {
        const distance = y - e.clientY + e.clientX - x;
        if (!moved && Math.abs(distance) < 2) return;
        moved = true;
        put(from + distance / (e.shiftKey ? 600 : 150) * (max - min));
      };
      host.onpointerup = () => { release(); if (moved) save(); };
      host.onpointercancel = () => { release(); put(from); };
    },
  } };
}

// A dial.
export function Knob({ caption, size = 30, ...control }: KnobProps) {
  const dial = useRef<SVGGElement>(null), arc = useRef<SVGPathElement>(null), output = useRef<HTMLOutputElement>(null);
  const { range, gestures } = useControl(control, (at, start, words) => {
    dial.current!.setAttribute('transform', `rotate(${at * SWEEP - SWEEP / 2} 20 20)`);
    arc.current!.setAttribute('stroke-dasharray', `0 ${Math.min(start, at) * 75} ${Math.abs(at - start) * 75} 100`);
    if (output.current) output.current.textContent = words;
  });
  return <span className={control.curve ? 'knob byCurve' : 'knob'} {...gestures}>
    {range}
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path className="knobTrack" d="M7.98 32.02A17 17 0 1 1 32.02 32.02"/>
      <path ref={arc} className="knobArc" pathLength="75" d="M7.98 32.02A17 17 0 1 1 32.02 32.02"/>
      <g ref={dial}><circle className="knobFace" cx="20" cy="20" r="12.5"/><path className="knobMark" d="M20 9.5v6"/></g>
    </svg>
    {caption && <b>{caption}</b>}
    {caption && <output ref={output}/>}
  </span>;
}

// The same control as a flat field with the value in it, for places where a dial is too large.
export function ValueField(control: ControlProps) {
  const bar = useRef<HTMLElement>(null), value = useRef<HTMLElement>(null);
  const { range, gestures } = useControl(control, (at, start, words) => {
    bar.current!.style.left = Math.min(start, at) * 100 + '%';
    bar.current!.style.width = Math.abs(at - start) * 100 + '%';
    value.current!.textContent = words;
  });
  return <span className={'valueField' + (control.min < 0 ? ' middle' : '') + (control.curve ? ' byCurve' : '')} {...gestures}>
    {range}<i ref={bar}/><b ref={value} aria-hidden="true"/>
  </span>;
}
