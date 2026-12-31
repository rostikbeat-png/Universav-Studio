import { useLayoutEffect, useRef } from 'react';
import { nativeChange } from './nativeChange';

interface KnobProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  // The value of a double click. The arc starts there when it lies inside the range, for example in the middle of a pan.
  rest: number;
  text: (value: number) => string;
  caption?: string;
  size?: number;
  // Shown when a curve moves this control, so the dial has no effect.
  curve?: string;
  onPreview?: (value: number) => void;
  onCommit: (value: number) => void;
}

const SWEEP = 270;

// A dial over a native range input: the keyboard, screen readers and one change event per gesture stay as with a slider.
export function Knob({ id, label, value, min, max, step, rest, text, caption, size = 30, curve, onPreview, onCommit }: KnobProps) {
  const input = useRef<HTMLInputElement>(null), dial = useRef<SVGGElement>(null);
  const arc = useRef<SVGPathElement>(null), output = useRef<HTMLOutputElement>(null);
  const part = (v: number) => (v - min) / (max - min);
  const start = rest > min && rest < max && part(rest) === .5 ? .5 : 0;
  function paint() {
    const node = input.current;
    if (!node) return;
    const now = node.valueAsNumber, at = part(now), a = Math.min(start, at) * 75, b = Math.abs(at - start) * 75;
    dial.current?.setAttribute('transform', `rotate(${at * SWEEP - SWEEP / 2} 20 20)`);
    arc.current?.setAttribute('stroke-dasharray', `0 ${a} ${b} 100`);
    if (output.current) output.current.textContent = text(now);
    node.title = curve || label + ' · ' + text(now);
  }
  function put(next: number) {
    const node = input.current!;
    node.value = String(next);
    paint();
    onPreview?.(node.valueAsNumber);
  }
  useLayoutEffect(paint);
  const save = () => input.current!.dispatchEvent(new Event('change', { bubbles: true }));
  const change = nativeChange(raw => onCommit(+raw), value);
  return <span className={curve ? 'knob byCurve' : 'knob'} title={curve} onDoubleClick={() => { put(rest); save(); }}
    onPointerDown={event => {
      if (event.button) return;
      event.preventDefault();
      const host = event.currentTarget, from = input.current!.valueAsNumber, y = event.clientY, x = event.clientX;
      let moved = false;
      input.current!.focus({ preventScroll: true });
      host.setPointerCapture(event.pointerId);
      host.onpointermove = e => {
        const distance = y - e.clientY + e.clientX - x;
        if (!moved && Math.abs(distance) < 2) return;
        moved = true;
        put(from + distance / (e.shiftKey ? 600 : 150) * (max - min));
      };
      host.onpointerup = () => { host.onpointermove = host.onpointerup = host.onpointercancel = null; if (moved) save(); };
      host.onpointercancel = () => { host.onpointermove = host.onpointerup = host.onpointercancel = null; put(from); };
    }}>
    <input ref={node => { input.current = node; return change(node); }} id={id} type="range"
      min={min} max={max} step={step} defaultValue={value} aria-label={label}
      onInput={() => { paint(); onPreview?.(input.current!.valueAsNumber); }}/>
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path className="knobTrack" d="M7.98 32.02A17 17 0 1 1 32.02 32.02"/>
      <path ref={arc} className="knobArc" pathLength="75" d="M7.98 32.02A17 17 0 1 1 32.02 32.02"/>
      <g ref={dial}><circle className="knobFace" cx="20" cy="20" r="12.5"/><path className="knobMark" d="M20 9.5v6"/></g>
    </svg>
    {caption && <b>{caption}</b>}
    {caption && <output ref={output}/>}
  </span>;
}
