import { bridge } from '../bridge';
import { EditorSlider } from '../EditorSlider';
import type { LocalProducerView } from '../producer';
import { SoundArt } from '../SoundArt';
import { IconButton, StudioIcon } from '../StudioIcon';
import { Credits } from './AccountStorage';

const { actions, tr } = bridge;

function Report({ view }: { view: LocalProducerView }) {
  return <div className={view.warning ? 'bubble pre warn' : 'bubble pre'}>{view.message}
    {view.undo && <button className="ghost" onClick={actions.undoReport}>
      <StudioIcon name="undo" size={15}/>{tr("Скасувати зміну")}</button>}
    <IconButton name="close" label={tr("Приховати звіт")} onClick={actions.hideReport}/>
  </div>;
}

function Plan({ plan }: { plan: NonNullable<LocalProducerView['plan']> }) {
  return <div className="bubble v">
    <b>{plan.title}</b>
    <div className="pre">{plan.text}</div>
    <small>{plan.changes}</small>
    <div className="row">
      {plan.again && <button className="ghost" onClick={() => actions.askProducer()}>{tr("Ще варіант")}</button>}
      {!plan.fresh && <button onClick={() => actions.listenLocal(false)}><StudioIcon name="play" size={14}/>{tr("До")}</button>}
      <button onClick={() => actions.listenLocal(true)}><StudioIcon name="play" size={14}/>
        {plan.fresh ? tr("Слухати") : tr("Після")}</button>
      <IconButton name="stop" label={tr("Зупинити прослуховування")} onClick={actions.stopPlan}/>
      <button className="primary" onClick={actions.acceptLocal}>{tr("Прийняти")}</button>
      <button className="ghost" onClick={actions.rejectLocal}>{tr("Відхилити")}</button>
    </div>
  </div>;
}

// The producer with built-in rules, without a model.
export function LocalProducer() {
  const view = actions.localProducer();
  const suggestions = [
    ['moon', tr("Зроби темніше")], ['wind', tr("Додай піску")], ['audio-waveform', tr("Бас не дерев’яний")],
    ['layers-2', tr("Мелодія не одна")], ['git-branch', tr("Переходи зрозумілі")],
  ] as const;
  const variants = [
    ['workflow', tr("Інша схема"), 'scheme'], ['sliders-vertical', tr("Інші звуки"), 'sounds'], ['dice-5', tr("Здивуй мене"), 'notes'],
  ] as const;
  return <>
    {view.hosted && <Credits/>}
    {view.message && <Report view={view}/>}
    {view.busy ? <p className="bubble">{tr("Готую план…")}</p>
      : view.plan ? <Plan plan={view.plan}/>
      : !view.message && <div className="intro"><SoundArt/>
        <h2>{tr("Що змінимо в біті?")}</h2>
        <p>{tr("Опиши ідею або вибери дію. Спочатку прослухай зміни, потім прийми їх.")}</p>
      </div>}
    <div className="caption">{tr("Швидкі дії")}</div>
    <div className="v actions">{suggestions.map(([image, text]) =>
      <button key={image} className="suggestion" onClick={() => actions.askProducer(text)}>
        <StudioIcon name={image} size={17}/><span className="grow">{text}</span><StudioIcon name="arrow-up-right" size={15}/>
      </button>)}</div>
    <div className="caption">{tr("Варіації")}</div>
    <div className="variants">{variants.map(([image, text, kind]) =>
      <button key={kind} className="variant" onClick={() => actions.varyBeat(kind)}>
        <StudioIcon name={image} size={16}/><span>{text}</span></button>)}</div>
    <details><summary>{tr("ДНК стилю ·")} {view.seed}</summary><div className="v">
      <small>{tr("Параметри наступного біта")}</small>
      {view.dna.map(({ name, value }, i) => <EditorSlider key={i} label={name} value={value} min={0} max={100} step={1}
        onCommit={next => actions.setDna(i, next)}/>)}
      <small>{view.about}</small>
    </div></details>
    <details><summary>{tr("Записи та автори")}</summary><div className="pre small">{view.credits}</div></details>
    <button className="ghost" onClick={actions.openBrief}><StudioIcon name="copy" size={16}/><span>{tr("Текстовий бриф")}</span></button>
  </>;
}

export function LocalTask() {
  const { draft, scope, scopes, busy } = actions.localProducer();
  return <div className="compose"><div className="prompt">
    <textarea aria-label={tr("Завдання продюсеру")} placeholder={tr("Напиши завдання продюсеру…")} defaultValue={draft}
      onInput={e => actions.draftTask(e.currentTarget.value)}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
        e.preventDefault();
        actions.askProducer();
      }}/>
    <div className="flex spread">
      <select aria-label={tr("Область правок")} defaultValue={scope} onChange={e => actions.producerScope(e.currentTarget.value)}>
        {scopes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button className="square primary" title={tr("Підготувати план")} aria-label={tr("Підготувати план")}
        disabled={busy} onClick={() => actions.askProducer()}><StudioIcon name="send"/></button>
    </div>
  </div></div>;
}
