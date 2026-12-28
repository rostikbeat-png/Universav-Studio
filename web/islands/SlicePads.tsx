import { useRef } from 'react';
import { bridge } from '../bridge';

const { actions, tr } = bridge;

export function SlicePads() {
  const { count, order } = actions.slicesView();
  const marker = useRef<HTMLInputElement>(null);
  return <>
    {Array.from({ length: count }, (_, i) =>
      <button key={i} onClick={() => actions.hitPad(i)}>{tr("Пед ") + (i + 1)}</button>)}
    <label>{tr("Мітка, с")} <input ref={marker} type="number" step={.01} id="marker"/></label>
    <button onClick={() => actions.splitAt(marker.current!.valueAsNumber)}>{tr("Розрізати")}</button>
    <button onClick={actions.clearSlices}>{tr("Очистити чергу")}</button>
    <span>{order.map(n => n + 1).join(" → ")}</span>
    {order.length > 0 && <button onClick={actions.arrangeSlices}>{tr("Зібрати на новій доріжці")}</button>}
  </>;
}
