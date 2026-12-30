import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

export function BrowserHead() {
  return <div className="flex">
    <b className="grow">{tr("Звуки")}</b>
    <IconButton name="lib" label={tr("Бібліотека звуків")} onClick={actions.openLibrary} />
    <IconButton name="stop" label={tr("Зупинити прослуховування")} onClick={actions.stopSound} />
    <IconButton name="close" label={tr("Згорнути")} onClick={actions.toggleBrowser} />
  </div>;
}

export function BrowserSounds() {
  const { soundFilter, soundGroup, page, pages, total, synths, items } = actions.browserSounds();
  return <>
    <input id="soundSearch" type="search" placeholder={tr("Звук або тег…")} defaultValue={soundFilter}
      onInputCapture={e => actions.browseSounds(0, 'search', e.currentTarget.value)} />
    <div className="flex">
      <select aria-label={tr("Усі категорії")} value={soundGroup}
        onChange={e => actions.browseSounds(0, 'group', e.currentTarget.value)}>
        <option value="">{tr("Усі категорії")}</option>
        {actions.soundFilters().categories.map(c => <option key={c} value={c}>{tr(c)}</option>)}
      </select>
    </div>
    <div id="sounds">
      {synths.length > 0 && <small>{tr("Інструмент")}</small>}
      {synths.map(({ key, name }) => <button key={key} className="instrument ghost"
        title={tr("На клавіші")} onClick={() => actions.useInstrument(key)}>
        <StudioIcon name={key === 'drum' ? 'drum' : 'keys'} size={16} /><span>{name}</span>
      </button>)}
      <small>{' ' + total + ' ' + tr("збігів")}</small>
      {items.map(e => <div key={e.id} className="soundItem" draggable data-id={e.id}
        onDragStart={event => event.dataTransfer.setData('application/x-studio-sound', e.id)}>
        <IconButton name="play" label={tr("Слухати")} onClick={() => actions.hearSound(e.id)} />
        <button className="soundName ghost" title={e.name} onClick={() => actions.info(e.id)}>
          {e.name}<small>{e.meta}</small></button>
        <IconButton name="keys" label={tr("На клавіші")} onClick={() => actions.insertSound(e.id, true)} />
        <IconButton name="plus" label={tr("+ Кліп")} onClick={() => actions.insertSound(e.id, false)} />
      </div>)}
    </div>
    <div className="flex spread" id="soundPages">
      <IconButton name="left" label={tr("Назад")} disabled={!page} onClick={() => actions.browseSounds(page - 1)} />
      {page + 1} / {pages}
      <IconButton name="right" label={tr("Далі")} disabled={page + 1 >= pages} onClick={() => actions.browseSounds(page + 1)} />
    </div>
  </>;
}
