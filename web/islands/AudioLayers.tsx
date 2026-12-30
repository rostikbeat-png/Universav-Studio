import { useRef, useState } from 'react';
import { studio } from '../studio';
import type { LayerMode } from '../dialogs';

const { actions, tr } = studio;

export function AudioLayers() {
  const [busy, setBusy] = useState(false);
  const progress = useRef<HTMLProgressElement>(null);

  async function run(mode: LayerMode) {
    if (busy) return;
    setBusy(true);
    try {
      await actions.processLayers(mode, value => {
        if (!progress.current) return;
        progress.current.hidden = false;
        progress.current.value = value;
      });
    } finally {
      if (progress.current?.closest('dialog')?.open) progress.current.hidden = true;
      setBusy(false);
    }
  }

  return <>
    <p>{tr("Розділення на атаки, бас, центр і залишок. Алгоритм аналізує частоти та стерео. У центрі можуть залишитися інструменти. До 180 с.")}</p>
    <div className="row">
      <button id="splitLayers" className="primary" disabled={busy} onClick={() => run('tracks')}>{tr("На доріжки")}</button>
      <button id="saveLayers" disabled={busy} onClick={() => run('zip')}>WAV · ZIP</button>
    </div>
    <p>{tr("Для окремого вокалу можна додати два тихих дублі зі зміщенням у часі й висоті.")}</p>
    <button id="doubleVox" disabled={busy} onClick={() => run('double')}>{tr("Стереодубль")}</button>
    <progress ref={progress} hidden id="splitPct" max="1" aria-label={tr("Аудіошари")} />
  </>;
}
