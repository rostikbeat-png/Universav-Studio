import { useRef, useState } from 'react';
import { bridge } from '../bridge';

const { actions, tr } = bridge;

// Edits of this session, the newest first.
export function SessionHistory() {
  const { labels } = actions.projectHistory();
  if (!labels.length) return tr("Історія поки порожня");
  return labels.map((label, index) => <div className="row" key={index}>
    <span className="grow">{label}</span>
    <button onClick={() => actions.rewindTo(index)}>{tr("До зміни")}</button>
  </div>).reverse();
}

function BinButton({ index, purge }: { index: number; purge: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await actions.binAction(index, purge);
    setBusy(false);
  };
  const place = purge ? { 'data-purge': index } : { 'data-restore': index };
  return <button {...place} className={purge ? '' : 'primary'} disabled={busy} onClick={run}>
    {purge ? tr("Видалити") : tr("Відновити")}
  </button>;
}

export function TrashDialog() {
  const { hosted, rows } = actions.binDialog();
  return <>
    <small>{hosted ? tr("Відновлення протягом 30 днів. Спільний доступ потрібно надати заново.")
      : tr("Офлайн-копії зберігаються до ручного очищення.")}</small>
    {rows.map(({ name, date }, index) => <div className="row" key={index}>
      <b className="grow">{name}</b><small>{date}</small>
      <BinButton index={index} purge={false}/><BinButton index={index} purge/>
    </div>)}
    {!rows.length && tr("Кошик порожній")}
  </>;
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
