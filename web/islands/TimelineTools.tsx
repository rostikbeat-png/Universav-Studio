import { useReducer } from 'react';
import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = bridge;

function RegionTools() {
  const { audio, exists, split, bar } = actions.regionTools();
  if (!exists) return audio
    ? <IconButton name="upload" label={tr("Імпорт аудіо")} onClick={actions.importFiles}/>
    : <button id="emptyMidi" className="on" title={tr("Новий MIDI-кліп")} onClick={actions.emptyRegion}>
        <StudioIcon name="plus" size={16}/><span>MIDI</span></button>;
  return <>
    <IconButton name="copy" id="copyRegion" label={tr("Зробити копію")} onClick={() => actions.editRegion('copy')}/>
    <IconButton name="scissors" id="splitRegion" disabled={!split} label={tr("Розрізати") + ' · ' + (bar + 1)}
      onClick={() => actions.editRegion('split')}/>
    <IconButton name="trash" id="deleteRegion" label={tr("Прибрати кліп")} onClick={() => actions.editRegion('delete')}/>
  </>;
}

export function TimelineTools() {
  const view = actions.timelineTools();
  const [, update] = useReducer((n: number) => n + 1, 0);
  return <>
    <IconButton id="browserToggle" name="lib" label={tr("Звуки")} active={view.browser} onClick={actions.toggleBrowser}/>
    <div className="rail">
      <b>{tr("Аранжування")}</b>
      <small className="detailsCount">{view.total} {tr("такт. ·")} {view.time}</small><div className="sep"/>
      {(['cut', 'mute'] as const).map(mode =>
        <button key={mode} className={view.mode === mode ? 'tiny on' : 'tiny'} aria-pressed={view.mode === mode}
          title={mode === 'cut' ? tr("Розрізати за тактом · C") : tr("Вимкнути кліп · Shift M")}
          onClick={() => actions.clipMode(mode)}>{mode === 'cut' ? <StudioIcon name="scissors" size={15}/> : 'M'}</button>)}
      <IconButton name="loop" label={tr("Цикл за діапазоном")} active={!!view.range && view.cycle === 'range'} onClick={actions.cycleDialog}/>
      <IconButton name="text" label={tr("Нотатки проєкту")} onClick={actions.journal}/>
      <IconButton name="copy" label={tr("Спільний доступ")} onClick={actions.shareProject}/>
      <RegionTools/>
      <button className="ghost" onClick={actions.editSections}><StudioIcon name="layers" size={16}/><span>{tr("Секції")}</span></button>
      <button className="ghost" onClick={actions.clipTools}><StudioIcon name="scissors" size={16}/><span>{tr("Фрагмент")}</span></button>
      <IconButton name="crosshair" extra={view.follow ? 'on' : ''} label={tr("Слідкувати за курсором")}
        onClick={() => { actions.toggleFollow(); update(); }}/>
      <div className="grow"/>
      <div className="cycle flex"><StudioIcon name="loop" size={15}/>
        <select aria-label={tr("Межі циклу")} value={view.cycle} onChange={event => actions.setCycle(event.currentTarget.value)}>
          <option value="project">{tr("Проєкт")}</option><option value="section">{tr("Секція")}</option>
          <option value="bar">{tr("Такт")}</option>
          {view.range && <option value="range">{view.range}</option>}
        </select>
      </div>
      <div className="flex zoom">
        <IconButton name="zoom-out" label={tr("Зменшити масштаб")} onClick={() => actions.timelineZoom(.8)}/>
        <button className="ghost mono" title={tr("Скинути масштаб")} onClick={() => actions.timelineZoom(1)}>{view.zoom}%</button>
        <IconButton name="zoom-in" label={tr("Збільшити масштаб")} onClick={() => actions.timelineZoom(1.25)}/>
      </div>
    </div>
    <IconButton name="maximize-2" label={tr("Розгорнути або згорнути доріжки")} onClick={actions.expandTimeline}/>
  </>;
}
