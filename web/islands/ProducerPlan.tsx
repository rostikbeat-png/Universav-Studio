import type { CSSProperties } from 'react';
import { bridge } from '../bridge';
import type { ArrangementPlan, PlanView } from '../producer';
import { IconButton } from '../StudioIcon';
import { ProducerForm } from './ProducerForm';
import { OutcomeReport } from './OutcomeReport';
import { ProducerBeat } from './ProducerBeat';

const { actions, tr } = bridge;

function Arrangement({ plan }: { plan: ArrangementPlan }) {
  return <>
    <div className="creationSummary">
      <strong>{plan.style}</strong>
      <span>{plan.tempo + ' BPM · ' + plan.key + ' · ' + plan.bars + ' ' + tr("тактів") + ' · ' + plan.duration}</span>
    </div>
    <div className="energyPreview" role="img" aria-label={tr("Енергія секцій")}>
      {plan.sections.map(s => <span key={s.start} title={s.label + ': ' + s.energy}
        style={{ '--units': s.bars, '--energy': s.level + '%' } as CSSProperties} />)}
    </div>
    <ol className="sectionPlan">{plan.sections.map(s => <li key={s.start}>
      <span className="sectionBars">{s.start + 1 + '–' + (s.start + s.bars)}</span>
      <div><b>{s.label}</b><small>{s.energy + ' · ' + s.focus}</small></div>
    </li>)}</ol>
    <div className="creationRoles">{plan.roles.map(role => <span key={role}>{role}</span>)}</div>
    <small>{tr("Музичний рушій створить шість окремих редагованих партій із вбудованими інструментами. Вокальна доріжка порожня. Енергія та акцент впливають на динаміку. Поточний проєкт не зміниться.")}</small>
  </>;
}

// Who writes the notes of the approved plan. The studio rules are the button below.
function BeatOffer({ beat, pending }: { beat: { credits: number; disabled: boolean; article: string; note: string; consent: string }; pending: boolean }) {
  return <form id="beatForm" className="v" onSubmit={e => {
    e.preventDefault();
    actions.startBeat(new FormData(e.currentTarget));
  }}>
    <b>{tr("Хто напише ноти?")}</b>
    <small>{beat.note}</small>
    <label className="v">{tr("Артист, продюсер або жанр для довідки з Вікіпедії")}
      <input id="beatArticle" name="article" key={beat.article} defaultValue={beat.article} maxLength={80} autoComplete="off" disabled={pending || beat.disabled} /></label>
    <small>{tr("Англійська назва. Порожнє поле означає без пошуку.")}</small>
    <label className="mixConsent"><input id="beatConsent" name="consent" type="checkbox" required disabled={pending || beat.disabled} />{beat.consent}</label>
    <button id="beatStart" className="primary" disabled={pending || beat.disabled}>
      {tr("Модель напише ноти · ") + beat.credits + tr(" кр.")}</button>
  </form>;
}

function Preview({ plan, pending }: { plan: NonNullable<PlanView['preview']>; pending: boolean }) {
  return <div className="bubble v" id="planCard">
    <b>{tr("Попередній перегляд")}</b>
    {plan.kind === 'original' ? <Arrangement plan={plan} /> : <>
      <ul>{plan.edits.map((e, i) => <li key={i}><b>{e.track}</b><br />{e.change}</li>)}</ul>
      <div className="row">
        <button id="mixBefore" disabled={pending} onClick={() => actions.listenPlan(false)}>{tr("До")}</button>
        <button id="mixAfter" disabled={pending} onClick={() => actions.listenPlan(true)}>{tr("Після")}</button>
        <IconButton name="stop" label={tr("Зупинити")} disabled={pending} onClick={actions.stopPlan} />
      </div>
    </>}
    {plan.kind === 'original' && plan.beat && <BeatOffer beat={plan.beat} pending={pending} />}
    <div className={plan.kind === 'original' ? 'v' : 'row'}>
      <button id="mixApprove" className={plan.kind === 'original' && plan.beat ? undefined : 'primary'} disabled={pending} onClick={actions.approvePlan}>
        {plan.kind === 'original' && plan.beat ? tr("Створити новий проєкт за правилами студії · 0 кр.") : plan.kind === 'original' ? tr("Створити новий оригінальний проєкт за планом") : tr("Прийняти")}
      </button>
      <button id="mixReject" disabled={pending} onClick={actions.rejectPlan}>{tr("Відхилити")}</button>
    </div>
  </div>;
}

export function ProducerPlan() {
  const { original, pending, error, status, quota, created, preview, outcome } = actions.planView();
  const beat = original ? actions.beatView() : null;
  if (beat) return <section className="mixDesk v creationDesk"><ProducerBeat beat={beat} /></section>;
  return <section className={original ? 'mixDesk v creationDesk' : 'mixDesk v'}>
    {original && <div className="creationIntro">
      <small className="creationEyebrow">{tr("ВІД ІДЕЇ ДО АРАНЖУВАННЯ")}</small>
      <h2>{tr("Створи новий трек")}</h2>
      <p>{tr("Опиши звучання, отримай план секцій та створи окремий редагований проєкт.")}</p>
    </div>}
    {quota && <>
      <div className="flex spread"><b>{tr("Кредити ·")} {quota.remaining} / {quota.daily}</b>
        <IconButton name="activity" label={tr("Оновити")} disabled={pending} onClick={actions.refreshProjects} />
      </div>
      <small>{tr("1 кредит за план, навіть якщо відхилите. Дійсний 5 хвилин.")}</small>
    </>}
    <div id="producerStatus" className={error ? 'producerError' : ''} role={error ? 'alert' : 'status'}
      aria-live={error ? 'assertive' : 'polite'}>{status}</div>
    {created && <div className="postCreate">
      <button type="button" className="primary" onClick={actions.openCreated}>{tr("Відкрити створений трек")}</button>
      <button type="button" onClick={actions.openLibrary}>{tr("Пошук звуків і семплів")}</button>
      <small>{tr("Додавання ліцензованих звуків — лише вручну. Нічого не завантажено автоматично.")}</small>
    </div>}
    {preview && <Preview plan={preview} pending={pending} />}
    {outcome && <OutcomeReport outcome={outcome} />}
    <ProducerForm />
  </section>;
}
