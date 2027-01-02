import { useRef } from 'react';
import { ArrangementMap } from '../ArrangementMap';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { useHoverPlay } from '../useHoverPlay';

const { actions, tr } = studio;

export function NewProject() {
  const hover = useHoverPlay<string>(id => void actions.playTemplate(id));
  return <div className="hm-templates">
    <p>{tr("Біт складає студія, без ШІ: ви чуєте й відкриваєте той самий варіант. Далі змінюйте в ньому все.")}</p>
    <div className="hm-shelf">
      {actions.templatesView().map(card => <div className="hm-card" key={card.id}
        onPointerEnter={e => { if (card.generated && !card.playing) hover.enter(e, card.id); }} onPointerLeave={hover.leave}>
        <button className="hm-open" data-template={card.id} onClick={() => void actions.useTemplate(card.id)}>
          <span className="hm-picture"><ArrangementMap lanes={card.lanes} bars={card.bars} sections={card.generated ? undefined : card.sections} />
            {card.heard && <i id="trialLine" />}</span>
          <b className="hm-name">{card.title}</b>
          <span className="hm-facts"><i>{card.key}</i><i>{card.meter}</i><i>{card.bpm} BPM</i><i>{card.duration}</i></span>
          <small>{card.generated ? tr("Готові ноти й секції") : tr("Секції пісні, порожні доріжки")}</small>
        </button>
        {card.generated && <div className="hm-controls"><IconButton name={card.playing ? 'stop' : 'play'} active={card.playing}
          label={(card.playing ? tr("Зупинити") : tr("Прослухати")) + ' · ' + card.title} onClick={() => { if (!hover.click()) void actions.playTemplate(card.id); }} /></div>}
      </div>)}
      <div className="hm-card hm-new"><button data-template="producer" onClick={() => void actions.tellProducer()}>
        <span className="hm-picture"><StudioIcon name="sparkles" size={26} /></span>
        <b className="hm-name">{tr("Розказати продюсеру")}</b><small>{tr("Опишіть ідею словами, він запропонує варіанти")}</small>
      </button></div>
      <div className="hm-card hm-new"><button data-template="blank" onClick={() => void actions.useTemplate('blank')}>
        <span className="hm-picture"><StudioIcon name="plus" size={26} /></span>
        <b className="hm-name">{tr("Порожній проєкт")}</b><small>{tr("Доріжки без нот")}</small>
      </button></div>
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
