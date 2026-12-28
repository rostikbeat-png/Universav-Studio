import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { Pane } from '../editor';

const { actions, tr } = bridge;

export function EditorTabs() {
  const { pane, name, icon, inst, expanded } = actions.editorView();
  const tabs: [Pane, Parameters<typeof StudioIcon>[0]['name'], string][] = [
    inst === 'audio' ? ['audio', 'audio', tr("Аудіо")] :
      inst === 'drum' ? ['notes', 'studio', tr("Секвенсер")] : ['notes', 'keys', tr("Піано-рол")],
    ['mix', 'sliders-vertical', tr("Мікшер")],
    ['fx', 'mix', tr("Ефекти")],
    ['lyrics', 'text', tr("Текст")],
  ];
  return <>
    <div className="tabs">{tabs.map(([key, image, label]) =>
      <button key={key} className={pane === key ? 'active' : ''} aria-pressed={pane === key}
        onClick={() => actions.openPane(key)}><StudioIcon name={image} size={16}/><span>{label}</span></button>)}</div>
    <div className="grow"/>
    <button className="chosen ghost" title={tr("Доріжка")} onClick={actions.trackOptions}>
      <StudioIcon name={icon} size={16}/><span>{name}</span>
    </button>
    <IconButton name="ellipsis" label={tr("Доріжка")} onClick={actions.trackOptions}/>
    <IconButton name={expanded ? 'minimize-2' : 'maximize-2'} label={tr("Розгорнути або згорнути редактор")}
      onClick={actions.expandEditor}/>
  </>;
}
