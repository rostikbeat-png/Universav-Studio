import { useRef } from 'react';
import { studio } from '../studio';

const { actions, tr } = studio;

export function TrackOptions() {
  const { index, name, locked, removable } = actions.trackDialog();
  const input = useRef<HTMLInputElement>(null);
  return <>
    <label className="v">{tr("Назва доріжки")}<input id="laneName" ref={input} defaultValue={name} maxLength={56}/></label>
    <div className="row">
      <button className="primary" onClick={() => actions.setTrackName(index, input.current!.value)}>{tr("Зберегти назву")}</button>
      <button onClick={() => actions.cloneTrack(index)}>{tr("Зробити копію")}</button>
      <button onClick={() => actions.lockTrack(index)}>{locked ? tr("Розблокувати") : tr("Заблокувати")}</button>
    </div>
    <div className="row">
      <button onClick={() => actions.trackVst(index)}>VST3</button>
      <button className="danger" onClick={() => actions.clearTrack(index, false)}>{tr("Очистити")}</button>
      {removable && <button className="danger" onClick={() => actions.clearTrack(index, true)}>{tr("Видалити доріжку")}</button>}
    </div>
  </>;
}

export function NewTrack() {
  const kind = useRef<HTMLSelectElement>(null), name = useRef<HTMLInputElement>(null);
  return <>
    <select id="instrument" ref={kind} aria-label={tr("Тип")} defaultValue="synth">
      {Object.entries(actions.instruments()).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <input id="trackName" ref={name} placeholder={tr("Назва")}/>
    <button className="primary" onClick={() => actions.newTrack(kind.current!.value, name.current!.value)}>{tr("Створити")}</button>
  </>;
}
