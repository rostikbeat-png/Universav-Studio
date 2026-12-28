import type { CSSProperties } from 'react';
import { bridge } from '../bridge';

const { actions, tr } = bridge;

export function DrumGrid() {
  const { notes, mapped, colors, start, pitches, picked } = actions.drumView();
  const names: Record<number, string> = {
    36: tr("Бочка"), 38: tr("Малий"), 39: tr("Клеп"), 42: tr("Хет"), 46: tr("Відкр. хет"),
    49: tr("Креш"), 45: tr("Том"), 51: tr("Райд"), 37: tr("Рім"),
  };
  const keys = new Set([36, 38, 42, 46, 39, 45, 49]);
  // Index once per bar. Overlapping hits keep the first note, as in the original sequencer.
  const hits = new Map<number, number>();
  notes.forEach(({ n, s }, i) => {
    keys.add(n);
    const step = Math.floor(s) - start;
    const cell = n * 16 + step;
    if (step >= 0 && step < 16 && !hits.has(cell)) hits.set(cell, i);
  });
  mapped.forEach(n => keys.add(n));
  return <div id="drumgrid">{Array.from(keys, (n, k) =>
    <div className="drow" key={n} style={{ '--pad': colors[k % 7] } as CSSProperties}>
      <button className="drumkey" onClick={() => actions.audition(n)}>{names[n] || pitches[n]}</button>
      {Array.from({ length: 16 }, (_, step) => {
        const i = hits.get(n * 16 + step) ?? -1;
        return <button key={step} onClick={event => actions.togglePad(n, step, i, event.shiftKey)}
          className={'pad st' + step + (i >= 0 ? ' hit' : '') + (picked.has(i) ? ' picked' : '')}
          aria-label={pitches[n] + ' · ' + (step + 1)} aria-pressed={i >= 0}
          style={{ '--v': notes[i]?.v.toFixed(3) || 0 } as CSSProperties}/>;
      })}
    </div>)}</div>;
}
