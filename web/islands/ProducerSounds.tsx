import { useRef } from 'react';
import { bridge } from '../bridge';
import { StudioIcon } from '../StudioIcon';
import { OnlineCard } from './OnlinePanel';
import { onSelection } from './ProducerSelector';

const { actions, tr } = bridge;

function OnlineSearch({ online }: { online: NonNullable<ReturnType<typeof actions.finderView>['online']> }) {
  const s = actions.onlineView();
  const mine = !!online.query && s.q === online.query;
  return <div className="v foundOnline">
    <b>{tr("Онлайн-каталоги CC0")}</b>
    <select aria-label={tr("Онлайн-каталог")} value={s.source} onChange={e => actions.selectSource(e.currentTarget.value)}>
      <option value="vcsl">VCSL · {tr("Інструменти")}</option>
      <option value="stargate">Stargate · {tr("Барабани та FX")}</option>
      <option value="openverse">Openverse · {tr("Звукові ефекти")}</option>
    </select>
    <button type="button" id="find-online" disabled={s.busy || !online.query} onClick={actions.searchOnlineFound}>
      {tr("Шукати онлайн")}{online.query && ': ' + online.query}
    </button>
    <small>{online.query ? tr("Лише після натискання в інтернет підуть ці слова. Проєкт і звуки лишаються тут.")
      : tr("Для онлайн-пошуку назвіть інструмент або напишіть слово англійською.")}</small>
    {mine && s.busy && <small role="status">{tr("Пошук звуків…")}</small>}
    {mine && s.error && <small role="alert">{tr(s.error)}</small>}
    {mine && s.done && !s.busy && !s.items.length && <small>{tr("Нічого не знайдено. Спробуйте інший запит або каталог.")}</small>}
    {mine && !s.busy && s.items.slice(0, 10).map((e, i) => <OnlineCard key={e.id} s={s} index={i} />)}
  </div>;
}

function SoundFinder() {
  const view = actions.finderView();
  const input = useRef<HTMLInputElement>(null);
  return <>
    <form className="v" id="findForm" onSubmit={e => { e.preventDefault(); actions.findSounds(input.current!.value); }}>
      <label htmlFor="find-text">{tr("Який звук потрібен?")}</label>
      <input id="find-text" ref={input} type="search" maxLength={120} defaultValue={view.request}
        placeholder={tr("темний бас, короткий хет, луп 120 BPM")} onInputCapture={e => actions.draftSound(e.currentTarget.value)} />
      <button className="primary" id="find-send" disabled={view.busy}>{view.busy ? tr("Шукаю…") : tr("Знайти")}</button>
    </form>
    {view.note && <small id="find-note" role="status">{view.note}</small>}
    <div id="find-notes" aria-live="polite">{view.notes.map((text, i) => <p key={i}>{text}</p>)}</div>
    {view.cards.length > 0 && <>
      <small>{view.count} · {view.target}</small>
      <div className="v" id="find-cards">{view.cards.map(card => <article className="remoteSound" key={card.id} data-sound={card.id}>
        <div className="remoteTop"><b>{card.name}</b>{card.near && <span className="remoteBadge">{tr("схожий")}</span>}</div>
        <small>{card.details}</small>
        <div className="remoteActions foundActions">
          <button type="button" className="ghost" aria-pressed={card.playing} onClick={() => actions.hearFound(card.id)}>
            <StudioIcon name={card.playing ? 'stop' : 'play'} size={16} />{card.playing ? tr("Зупинити") : tr("Слухати")}</button>
          {view.sampler && !card.loop && <button type="button" className="ghost" title={view.sampler}
            aria-label={tr("Зробити інструментом доріжки") + ' ' + view.sampler} onClick={() => actions.addFound(card.id, true)}>
            <StudioIcon name="keys" size={16} />{tr("Інструмент")}</button>}
          <button type="button" className="remoteClip" onClick={() => actions.addFound(card.id, false)}>
            <StudioIcon name="plus" size={16} />{tr("Додати")}</button>
        </div>
      </article>)}</div>
      {view.sampler && <small>{tr("«Інструмент» замінить звук доріжки")} {view.sampler}</small>}
    </>}
    {view.online ? <OnlineSearch online={view.online} />
      : <small>{tr("Пошук працює без інтернету. Онлайн-каталоги доступні після входу на локальному сервері.")}</small>}
  </>;
}

function Step({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return <section className="card v soundStep"><b>{title}</b><small>{text}</small>{children}</section>;
}

function ClipTools() {
  const view = actions.clipView();
  const { plan, busy } = view;
  if (!view.clips.length) return <>
    <p>{tr("У проєкті немає аудіокліпів. Імпортуйте або запишіть звук, тоді його можна обробити тут.")}</p>
    <button type="button" className="primary" onClick={actions.importFiles}>{tr("Імпорт аудіо")}</button>
  </>;
  const blocked = busy || !view.clip || view.locked;
  return <>
    <label htmlFor="clip-choice">{tr("Аудіокліп")}</label>
    <select id="clip-choice" key={view.clip} defaultValue={view.clip} disabled={busy} ref={onSelection(actions.chooseClip)}>
      {!view.clip && <option value="">{tr("Виберіть кліп")}</option>}
      {view.clips.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
    {view.locked && <small>{tr("Доріжку заблоковано. Зніміть замок, щоб обробити кліп.")}</small>}
    {view.clip && !view.imported && <small>{tr("Ноти та Mid / Side працюють з імпортованим або записаним звуком, не з бібліотечним.")}</small>}
    {view.note && <div id="clip-note" role="status">{view.note}</div>}
    <Step title={tr("Інший інструмент для мелодії")} text={tr("Чистий запис одного голосу чи інструмента стане нотами на вибраному інструменті. Запис не зміниться.")}>
      <select id="clip-instrument" aria-label={tr("Інструмент")} defaultValue={view.instrument} disabled={busy} ref={onSelection(actions.chooseInstrument)}>
        {view.instruments.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      {!plan && <button type="button" className="primary" id="clip-prepare" disabled={blocked || !view.imported} onClick={actions.prepareInstrument}>
        {busy ? tr("Працюю…") : tr("Розпізнати ноти")}</button>}
      {plan && <div className="v" id="clip-plan">
        <span>{tr("Нот:")} {plan.count} · {tr("впевненість")} {plan.confidence}%</span>
        <details><summary>{tr("Виявлені ноти й позиції")}</summary><pre>{plan.notes}</pre></details>
        {plan.warnings.map((text, i) => <small key={i}>{text}</small>)}
        <div className="row">
          <button type="button" onClick={actions.hearInstrument}>{tr("Слухати")}</button>
          <button type="button" onClick={actions.stopPlan}>{tr("Зупинити")}</button>
        </div>
        <button type="button" className="primary" id="clip-apply" disabled={busy} onClick={actions.applyInstrument}>{tr("Застосувати · один крок Undo")}</button>
        <button type="button" onClick={actions.rejectInstrument}>{tr("Відхилити")}</button>
      </div>}
    </Step>
    <Step title={tr("Лише ноти")} text={tr("Аудіо в MIDI на простому синтезаторі, з переглядом нот перед додаванням.")}>
      <button type="button" disabled={blocked || !view.imported} onClick={() => actions.chooseTool('pitch')}>{tr("Відкрити")}</button>
    </Step>
    <Step title={tr("Розділити на шари")} text={tr("Атаки, бас, центр і залишок: на доріжки або архівом WAV.")}>
      <button type="button" id="clip-layers" disabled={blocked} onClick={actions.layerMenu}>{tr("Відкрити")}</button>
    </Step>
    <Step title="Mid / Side" text={tr("Центр і боки стереозапису на двох нових доріжках.")}>
      <button type="button" disabled={blocked || !view.imported} onClick={() => actions.chooseTool('mid-side')}>{tr("Відкрити")}</button>
    </Step>
    <Step title={tr("Нарізати на частини")} text={tr("За долями темпу, а якщо довжина не збігається, за атаками. Частини відкриються в редакторі кліпу.")}>
      <button type="button" id="clip-slice" disabled={busy || !view.clip} onClick={actions.sliceClip}>{tr("Нарізати")}</button>
    </Step>
  </>;
}

function Levels() {
  const { scope, scopes, busy, error, report } = actions.levelsView();
  const choice = useRef<HTMLSelectElement>(null);
  return <>
    <label htmlFor="level-scope">{tr("Що виміряти?")}</label>
    <select id="level-scope" ref={choice} defaultValue={scope} disabled={busy}>
      {scopes.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
    <button type="button" className="primary" id="level-send" disabled={busy} onClick={() => actions.measureLevels(choice.current!.value)}>
      {busy ? tr("Вимірюю…") : tr("Виміряти")}</button>
    {error && <div id="level-error" role="alert">{error}</div>}
    {report && <div className="bubble v" id="level-report" aria-live="polite">
      <b>{report.name}</b>
      {report.stale && <small>{tr("Проєкт змінився після вимірювання. Виміряйте ще раз.")}</small>}
      <dl className="levels">{report.items.map(([label, value], i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <b>{tr("Поради за правилами")}</b>
      <ul id="level-advice">{report.advice.map((text, i) => <li key={i}>{text}</li>)}</ul>
      {report.warnings.map((text, i) => <small key={i}>{text}</small>)}
    </div>}
    <small>{tr("Усе рахується на цьому комп’ютері й нічого не змінює. Темп і тональність є оцінками. Пік береться за семплами, це не true peak.")}</small>
  </>;
}

export const soundTools: Record<string, () => React.ReactNode> = { 'find-sound': SoundFinder, 'clip-tools': ClipTools, measure: Levels };

export function ProducerSounds({ tool }: { tool: string }) {
  const Tool = soundTools[tool];
  return <div className="v producerSounds"><Tool key={tool} /></div>;
}
