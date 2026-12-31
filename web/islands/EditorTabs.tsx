import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { nativeChange } from '../nativeChange';
import type { Pane } from '../editor';

const { actions, tr } = studio;

// The head of the dock: what is open, its loudness, the tabs and the size of the dock.
export function EditorTabs() {
  const { pane, name, inst, place, expanded, volume, master } = actions.editorView();
  const tabs: [Pane, Parameters<typeof StudioIcon>[0]['name'], string][] = [
    inst === 'audio' ? ['audio', 'audio', tr("Аудіо")] :
      inst === 'drum' ? ['notes', 'studio', tr("Біт")] : ['notes', 'keys', tr("Піано-рол")],
    ['mix', 'sliders-vertical', tr("Мікшер")],
    ['fx', 'mix', tr("Ефекти")],
    ['lyrics', 'mic', tr("Текст")],
  ];
  const title = pane === 'mix' ? tr("Мікшер") : pane === 'lyrics' ? tr("Текст") : master ? tr("Ефекти майстра") : name;
  const own = (pane === 'notes' || pane === 'audio' || pane === 'fx') && !master;
  const size = expanded ? tr("Згорнути") : tr("Розгорнути");
  return <>
    {pane === 'notes' && <IconButton name="arrow-down-to-line" extra="dockMidi" label={tr("Зберегти MIDI доріжки")} onClick={actions.saveTrackMidi}/>}
    <button className="dockName" title={tr("Параметри доріжки")} disabled={!own} onClick={actions.trackOptions}>
      <span>{title}</span>{own && <small>{place}</small>}</button>
    {own && <label className="dockVolume">{tr("Гучн.")}
      <input type="range" min={0} max={1.35} step={.01} defaultValue={volume} aria-label={tr("Гучність ·") + ' ' + name}
        ref={nativeChange(value => actions.trackLevel('vol', +value), volume)}
        onInput={event => {
          actions.previewLevel('vol', event.currentTarget.valueAsNumber);
          event.currentTarget.nextElementSibling!.textContent = actions.decibels(event.currentTarget.valueAsNumber);
        }}/>
      <output ref={node => { if (node) node.textContent = actions.decibels(volume); }}/></label>}
    <div className="grow"/>
    <button className="dockExpand" aria-pressed={expanded} title={size} aria-label={size} onClick={actions.expandEditor}>
      <StudioIcon name={expanded ? 'minimize-2' : 'maximize-2'} size={14}/><span>{size}</span></button>
    <div className="grow"/>
    <div className="tabs">{tabs.map(([key, image, label]) =>
      <button key={key} className={pane === key ? 'active' : ''} aria-pressed={pane === key} title={label}
        onClick={() => actions.openPane(key)}><StudioIcon name={image} size={15}/><span>{label}</span></button>)}</div>
    <IconButton name="close" extra="dockClose" label={tr("Закрити редактор")} onClick={actions.closeEditor}/>
  </>;
}
