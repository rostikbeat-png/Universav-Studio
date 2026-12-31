import { useRef } from 'react';
import { ArrangementMap } from '../ArrangementMap';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

export function NewProject() {
  return <div className="hm-templates">
    <p>{tr("Біт складають правила студії, без ШІ: ви чуєте й відкриваєте той самий варіант. Далі змінюйте в ньому все.")}</p>
    <div className="hm-shelf">
      <div className="hm-card hm-new"><button data-template="blank" onClick={() => void actions.useTemplate('blank')}>
        <span className="hm-picture"><StudioIcon name="plus" size={26} /></span>
        <b className="hm-name">{tr("Порожній проєкт")}</b><small>{tr("Доріжки без нот")}</small>
      </button></div>
      {actions.templatesView().map(card => <div className="hm-card" key={card.id}>
        <button className="hm-open" data-template={card.id} onClick={() => void actions.useTemplate(card.id)}>
          <span className="hm-picture"><ArrangementMap lanes={card.lanes} bars={card.bars} sections={card.generated ? undefined : card.sections} /></span>
          <b className="hm-name">{card.title}</b>
          <span className="hm-facts"><i>{card.key}</i><i>{card.meter}</i><i>{card.bpm} BPM</i><i>{card.duration}</i></span>
          <small>{card.generated ? tr("Готові ноти й секції") : tr("Секції пісні, порожні доріжки")}</small>
        </button>
        {card.generated && <div className="hm-controls"><IconButton name={card.playing ? 'stop' : 'play'} active={card.playing}
          label={(card.playing ? tr("Зупинити") : tr("Прослухати")) + ' · ' + card.title} onClick={() => actions.playTemplate(card.id)} /></div>}
      </div>)}
    </div>
  </div>;
}

// A project of the list gets a new name. The project in the editor has its own dialog.
export function RenameListed() {
  const input = useRef<HTMLInputElement>(null);
  return <form className="hm-rename" onSubmit={e => { e.preventDefault(); void actions.saveProjectName(input.current!.value); }}>
    <input id="listedName" ref={input} required maxLength={140} defaultValue={actions.renamingName()} aria-label={tr("Назва проєкту")} />
    <button className="primary">{tr("Зберегти")}</button>
  </form>;
}
