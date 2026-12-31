import { useRef } from 'react';
import { studio } from '../studio';

const { actions, tr } = studio;

// Edits of this session, the newest first.
export function SessionHistory() {
  const { labels } = actions.projectHistory();
  if (!labels.length) return tr("Історія поки порожня");
  return labels.map((label, index) => <div className="row" key={index}>
    <span className="grow">{label}</span>
    <button onClick={() => actions.rewindTo(index)}>{tr("До зміни")}</button>
  </div>).reverse();
}

// Library sounds are read-only. Own sounds have tags, a root note and a tempo.
export function SoundDetails() {
  const { id, credit, own } = actions.soundDialog();
  const tags = useRef<HTMLInputElement>(null), root = useRef<HTMLInputElement>(null), speed = useRef<HTMLInputElement>(null);
  return <>
    <div className="pre">{credit}</div>
    {own && <>
      <label>{tr("Теги")} <input id="tag" ref={tags} defaultValue={own.tags}/></label>
      <label>{tr("Коренева нота MIDI")} <input type="number" id="root" ref={root} defaultValue={own.note}/></label>
      <label>{tr("BPM одного такту")} <input type="number" id="speed" ref={speed} defaultValue={own.bpm}/></label>
      <button onClick={() => actions.tagSound(id, tags.current!.value, root.current!.value, speed.current!.value)}>{tr("Записати")}</button>
    </>}
  </>;
}

export function TextBrief() {
  const text = useRef<HTMLTextAreaElement>(null);
  return <>
    <textarea id="veena" ref={text} style={{ minHeight: 320 }} defaultValue={actions.textBrief()}/>
    <button className="primary" onClick={() => actions.copyBrief(text.current!)}>{tr("Копіювати")}</button>
  </>;
}
