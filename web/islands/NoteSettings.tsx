import { bridge } from '../bridge';

const { actions, tr } = bridge;

export function NoteSettings() {
  const { note, pitches, end } = actions.noteSettingsView();
  const inputs: [string, string, number, number, number][] = [
    [tr("Початок"), 'ps', note.s, 0, end - .125],
    [tr("Тривалість"), 'pd', note.d, .125, 256],
    [tr("Сила"), 'pv', Math.round(note.v * 127), 1, 127],
  ];
  return <>
    <div className="row">
      <label className="v">{tr("Висота")} <select id="pp" defaultValue={note.n} aria-label={tr("Висота")}>
        {pitches.map((label, n) => <option key={n} value={n}>{label}</option>)}
      </select></label>
      {inputs.map(([label, id, value, min, max]) =>
        <label key={id} className="v">{label}<input id={id} type="number" step="any"
          min={min} max={max} defaultValue={+value.toFixed(3)}/></label>)}
    </div>
    <small>{tr("Час від початку проєкту в кроках по 1/16. У такті 16 кроків.")}</small>
    <div className="row">
      <button className="primary" onClick={actions.applyNote}>{tr("Застосувати")}</button>
      <button onClick={() => actions.editNotes('copy', true)}>{tr("Подвоїти")}</button>
      <button className="danger" onClick={() => actions.editNotes('delete', true)}>{tr("Видалити")}</button>
    </div>
  </>;
}
