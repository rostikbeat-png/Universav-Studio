import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { nativeChange } from '../nativeChange';

const { actions, tr } = studio;

export function NoteTools() {
  const { drum, from, to, end, count, small, snap, swing, label, picked, force, length } = actions.noteToolsView();
  return <>
    {label && <button className="noteEdit" onClick={actions.noteSettings}><StudioIcon name="square-pen" size={16}/>
      <span>{label}{picked > 1 ? ' × ' + picked : ''}</span></button>}
    <div className="flex pager">
      <IconButton name="left" label={tr("Попередні такти")} disabled={!from}
        onClick={() => actions.editorBar(Math.max(0, from - count))}/>
      <b>{from + 1 === to ? tr("Такт ") + to : tr("Такти ") + (from + 1) + '–' + to}</b>
      <IconButton name="right" label={tr("Наступні такти")} disabled={to === end} onClick={() => actions.editorBar(to)}/>
    </div>
    {!drum && <select aria-label={tr("Видимі такти")} defaultValue={count}
      ref={nativeChange(value => actions.rollSpan(+value), count)}>
      <option value="1">{tr("1 такт")}</option><option value="2">{tr("2 такти")}</option>
      {!small && <><option value="4">{tr("4 такти")}</option><option value="8">{tr("8 тактів")}</option></>}
    </select>}
    <StudioIcon name="magnet" size={15}/>
    <select aria-label={tr("Крок сітки")} defaultValue={snap} ref={nativeChange(value => actions.rollSnap(+value), snap)}>
      {[1, 2, 4, .5].map(step => <option key={step} value={step}>1/{16 / step}</option>)}
    </select>
    <button className="ghost qt" title={tr("Вибрані ноти або видимі такти")} onClick={actions.quantize}>
      <StudioIcon name="arrows-up-from-line" size={16}/><span>{tr("Квантувати")}</span></button>
    <label className="flex">{tr("Свінг")} <input type="range" min={0} max={.48} step={.01}
      defaultValue={swing} ref={nativeChange(value => actions.setSwing(+value), swing)}/></label>
    <div className="grow"/>
    <label className="flex">{tr("Сила")}<input aria-label={tr("Сила")} type="number" defaultValue={force}
      min={1} max={127} ref={nativeChange(actions.setForce, force)}/></label>
    {!drum && <label className="flex">{tr("Довжина")}<input aria-label={tr("Довжина")} type="number"
      min={.125} step={.125} defaultValue={+length.toFixed(3)} ref={nativeChange(actions.setLength, +length.toFixed(3))}/></label>}
    {picked > 0 && <>
      <IconButton name="copy-plus" label={tr("Подвоїти")} onClick={() => actions.editNotes('copy')}/>
      <IconButton name="trash" label={tr("Видалити")} onClick={() => actions.editNotes('delete')}/>
    </>}
  </>;
}
