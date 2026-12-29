import { useRef } from 'react';
import { nativeChange } from './nativeChange';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  band?: number;
  onCommit: (value: number) => void;
}

export function EditorSlider({ label, value, min, max, step, band, onCommit }: SliderProps) {
  const output = useRef<HTMLOutputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const change = nativeChange(raw => onCommit(+raw), value);
  return <label className={band ? undefined : 'slider'}>{label}
    <input type="range" min={min} max={max} step={step} defaultValue={value}
      aria-label={band ? band + ' Hz' : label}
      onInput={event => { if (output.current) output.current.value = event.currentTarget.value; }}
      ref={node => { input.current = node; return change(node); }}/>
    {/* A drag writes this text directly, so React must not own it. */}
    <output ref={node => {
      output.current = node;
      if (node && input.current !== document.activeElement) node.textContent = String(band ? value : +value.toFixed(2));
    }}/>
  </label>;
}
