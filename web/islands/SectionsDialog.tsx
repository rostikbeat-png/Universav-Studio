import { studio } from '../studio';
import { committed } from '../committed';
import type { SectionKind } from '../dialogs';

const { actions, tr } = studio;

// Every button that changes the order or number of sections opens the dialog again.
export function SectionsDialog() {
  const { rows, kinds } = actions.sectionsDialog();
  return <>
    <small>{tr("Розмір секцій зберігається. Перестановка переміщує ноти та аудіо за їхнім початком.")}</small>
    {rows.map(({ bars, title, kind }, i) => <div className="row" key={i}>
      <small>{bars}</small>
      <input maxLength={50} style={{ width: '12em' }} placeholder={tr("Назва")} defaultValue={title}
        ref={committed(value => studio.commit(tr("Секція"), project => { project.sections[i].title = value.trim(); }))}/>
      <select aria-label={tr("Вибір")} defaultValue={kind} onChange={event => {
        const value = event.currentTarget.value as SectionKind, plain = value === 'plain';
        studio.commit(tr("Секція"), project => { Object.assign(project.sections[i], { plain, id: plain ? 'v' : value }); });
      }}>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      {i > 0 && <button onClick={() => actions.moveSection(i)}>↑</button>}
      <button onClick={() => actions.repeatSection(i)}>{tr("Повторити секцію")}</button>
    </div>)}
    <button onClick={actions.addSection}>{tr("+ 4 порожні такти")}</button>
  </>;
}
