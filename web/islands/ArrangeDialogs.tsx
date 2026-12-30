import { useRef } from 'react';
import { studio } from '../studio';

const { actions, tr } = studio;

// Copy, cut and paste a bar or a section of the selected track.
export function FragmentDialog() {
  const { ranges, range, clipboard } = actions.fragmentDialog();
  const select = useRef<HTMLSelectElement>(null);
  const chosen = () => select.current!.value;
  return <>
    <div className="row">
      <select id="clipRange" ref={select} aria-label={tr("Вибір")} defaultValue={range}>
        {Object.entries(ranges).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <p>{tr("Операції діють на вибраній доріжці за початком нот і кліпів. Вставлення замінює матеріал від поточного такту.")}</p>
    <div className="row">
      <button onClick={() => actions.playFragment(chosen())}>{tr("Слухати разом")}</button>
      <button onClick={() => actions.copyFragment(chosen(), false)}>{tr("Копіювати")}</button>
      <button onClick={() => actions.copyFragment(chosen(), true)}>{tr("Вирізати")}</button>
      {clipboard && <button className="primary" onClick={actions.pasteFragment}>
        {tr("Вставити · ") + clipboard.name + ' · ' + clipboard.bars + tr(" т.")}</button>}
    </div>
  </>;
}

export function LoopRange() {
  const { from, to, total } = actions.loopRange();
  const first = useRef<HTMLInputElement>(null), last = useRef<HTMLInputElement>(null);
  return <>
    <div className="row">
      <input id="rangeA" ref={first} type="number" min={1} max={total} defaultValue={from}/>–
      <input id="rangeB" ref={last} type="number" min={1} max={total} defaultValue={to}/>
    </div>
    <button className="primary" onClick={() => actions.setLoopRange(+first.current!.value, +last.current!.value)}>{tr("Цикл")}</button>
  </>;
}

export function ProjectNotes() {
  const text = useRef<HTMLTextAreaElement>(null);
  return <>
    <textarea id="sessionNote" ref={text} rows={9} maxLength={16000} placeholder={tr("Ідеї, таймкоди, правки…")}
      defaultValue={actions.projectNotes()}/>
    <button className="primary" onClick={() => actions.saveNotes(text.current!.value)}>{tr("Зберегти")}</button>
  </>;
}
