import type { EngineView } from '../producer';
import { bridge } from '../bridge';
import { EngineStatus } from '../EngineStatus';
import { StudioIcon } from '../StudioIcon';

const { actions, tr } = bridge;

// Some existing integrations dispatch non-bubbling change events.
export function onSelection(select: (value: string) => void) {
  return (node: HTMLSelectElement | null) => {
    if (!node) return;
    const change = () => select(node.value);
    node.addEventListener('change', change);
    return () => node.removeEventListener('change', change);
  };
}

function Models({ groups }: { groups: EngineView['groups'] }) {
  return groups.map(group => <optgroup label={group.label} key={group.label}>
    {group.items.map(item => <option key={item.id} value={item.id} disabled={!item.enabled}>
      {item.label + (item.enabled || item.locked ? '' : ' · ' + tr("недоступно"))}
    </option>)}
  </optgroup>);
}

function ModelGuide({ view }: { view: EngineView }) {
  return <>
    {view.about && <small className="modelAbout">{view.about}</small>}
    {view.guide.models.length > 0 && <details className="engineInfo modelGuide">
      <summary>{view.guide.title}</summary>
      {view.guide.models.map(m => <small key={m.id} data-model={m.id} className={m.locked ? 'locked' : ''}>
        <b>{m.name}</b> · {m.about}{m.locked && <> <StudioIcon name="lock" size={12} /> {m.state}</>}
      </small>)}
    </details>}
  </>;
}

function Allowance({ view }: { view: EngineView }) {
  return <>
    {view.shared && <small className="providerState">
      {view.provider === 'free' ? tr("Спільний ліміт безкоштовних запитів: ") : tr("Спільний ліміт GPT: ")}
      {view.shared.remaining} / {view.shared.limit}
    </small>}
    {view.reason && <small>{view.reason}</small>}
  </>;
}

export function CommandEngine() {
  const view = actions.engineView(true);
  return <>
    <label htmlFor="studio-engine">{tr("Рушій команд")}</label>
    <select id="studio-engine" defaultValue={view.current} disabled={view.pending} ref={onSelection(actions.commandEngine)}>
      <option value="local">{tr("Локальні правила (без ШІ) · 0 кр.")}</option>
      <Models groups={view.groups} />
    </select>
    <ModelGuide view={view} />
    {view.unavailable && <small>{tr("Вибрана модель наразі недоступна. Оберіть інший рушій вручну.")}</small>}
    <EngineStatus engines={view.engines} />
    <Allowance view={view} />
  </>;
}

export function PartEngine() {
  const view = actions.engineView(false);
  return <>
    <label htmlFor="partEngine">{tr("Рушій / модель")}</label>
    <select key={view.current} id="partEngine" defaultValue={view.current} disabled={view.pending} ref={onSelection(actions.partEngine)}>
      <option value="rules">{tr("Без ШІ · правила студії · 0 кр.")}</option>
      <Models groups={view.groups} />
    </select>
    <ModelGuide view={view} />
    {view.unavailable && <small>{tr("Вибрана модель наразі недоступна. Оберіть інший рушій вручну.")}</small>}
    <details className="engineInfo">
      <summary>{tr("Стан підключення")}</summary>
      <EngineStatus engines={view.engines} />
      <Allowance view={view} />
    </details>
  </>;
}

export function ProducerSelector() {
  const view = actions.engineView(false), tools = view.studioMode || view.parts;
  const tabs = [
    ['spark', tr("Створити трек"), !tools && view.original, () => actions.producerTask(true)],
    ['layers', tr("Написати партію"), view.parts, actions.producerParts],
    ['sliders-vertical', tr("Редагувати мікс"), !tools && !view.original, () => actions.producerTask(false)],
    ['settings', view.toolsLabel, view.studioMode, actions.producerTools],
  ] as const;
  return <>
    <div className="creationTabs" role="group" aria-label={tr("Режим CoProducer")}>
      {tabs.map(([icon, text, active, select]) => <button key={icon} type="button" className={active ? 'active' : ''}
        aria-pressed={active} disabled={view.pending} onClick={select}>
        <StudioIcon name={icon} size={16} />{text}
      </button>)}
    </div>
    {!tools && <section className="mixSelect v">
      <label htmlFor="mixModel">{tr("Рушій / модель")}</label>
      <select id="mixModel" defaultValue={view.current} disabled={view.pending} ref={onSelection(actions.producerModel)}>
        <option value="">{tr("Продюсер · правила · 0 кр.")}</option>
        <option value="rules">{tr("Мікшер · правила · 0 кр.")}</option>
        <Models groups={view.groups} />
      </select>
      <ModelGuide view={view} />
      <details className="engineInfo">
        <summary>{tr("Стан підключення")}</summary>
        <small className={view.gptReady ? 'providerState ready' : 'providerState'}><span />
          {view.gptReady ? tr("GPT API доступний · платні запити лише за згодою")
            : view.provider === 'openai' ? view.reason || tr("GPT API наразі недоступний")
            : tr("Платний GPT API не активний · локальні правила доступні")}
        </small>
        <Allowance view={view} />
        <EngineStatus engines={view.engines} />
        {view.hosted && <button type="button" disabled={view.pending} onClick={actions.refreshProjects}>{tr("Оновити стан рушіїв")}</button>}
        {view.blueprint && <>
          <label htmlFor="mixTask">{tr("Завдання")}</label>
          <select id="mixTask" disabled={view.pending} defaultValue={view.original ? 'original' : 'mix'}
            ref={onSelection(value => actions.producerTask(value === 'original'))}>
            <option value="mix">{tr("Мікшер")}</option>
            <option value="original">{tr("Новий оригінальний трек")}</option>
          </select>
        </>}
      </details>
    </section>}
  </>;
}
