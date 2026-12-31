import { mixRoles, mixSpaces, type MixReason, type MixRole, type MixSpace } from '../../src/core/auto-mix.ts';
import type { MixAdvice } from '../../src/core/mix-advice.ts';
import type { MixReport, MixStep } from '../mix-master';
import { studio, useStudioSelector } from '../studio';
import { StudioIcon } from '../StudioIcon';
import { MasterStep } from './Mastering';
import { GenreSelect, signed } from './MixParts';

const { actions, tr } = studio;
const steps: MixStep[] = ['parts', 'mix', 'master'];
const stepNames = (): Record<MixStep, string> => ({ parts: tr("Партії"), mix: tr("Мікс"), master: tr("Мастер") });
const roleNames = (): Record<MixRole, string> => ({
  drums: tr("Ударні"), percussion: tr("Перкусія"), bass: tr("Бас"), vocal: tr("Вокал"), backing: tr("Бек-вокал"),
  melody: tr("Мелодія"), chords: tr("Акорди"), pad: tr("Фон"), other: tr("Інше"),
});
const spaceNames = (): Record<MixSpace, string> => ({
  dry: tr("Сухо"), room: tr("Кімната"), plate: tr("Пластина"), hall: tr("Зала"),
});

function Stepper({ step }: { step: MixStep }) {
  const names = stepNames();
  return <ol className="mm-steps">{steps.map((key, i) =>
    <li key={key}><button type="button" className={key === step ? 'mm-step mm-on' : 'mm-step'} data-mix-step={key}
      aria-current={key === step ? 'step' : undefined} onClick={() => actions.mixStep(key)}>
      <span>{i + 1}</span>{names[key]}</button></li>)}</ol>;
}

function Parts() {
  const { parts } = actions.mixView(), roles = roleNames();
  return <>
    <p className="mm-note">{tr("Перевірте, що грає кожна доріжка. Від цього залежать її рівень, місце в стерео та ефекти.")}</p>
    <ul className="mm-parts">{parts.map(({ index, name, role, color, icon, locked, muted, empty }) =>
      <li key={index} className={muted || empty ? 'mm-idle' : undefined}>
        <span className="mm-icon" style={{ color }}><StudioIcon name={icon} size={16} /></span>
        <span className="mm-name" title={name}>{name}</span>
        <small>{locked ? tr("заблокована, не зміниться") : empty ? tr("порожня") : muted ? tr("вимкнена") : ''}</small>
        <button type="button" className="square ghost" disabled={empty} title={tr("Послухати доріжку")}
          aria-label={tr("Послухати доріжку") + ' ' + name} onClick={() => actions.hearPart(index)}><StudioIcon name="play" size={16} /></button>
        <select value={role} data-mix-role={index} aria-label={tr("Роль доріжки") + ' ' + name}
          onChange={e => actions.mixRole(index, e.currentTarget.value as MixRole)}>
          {mixRoles.map(key => <option key={key} value={key}>{roles[key]}</option>)}
        </select>
      </li>)}</ul>
    <div className="mm-actions"><button type="button" className="mm-main" onClick={() => actions.mixStep('mix')}>{tr("Далі: мікс")}</button></div>
  </>;
}

function advice({ id, value, limit }: MixAdvice) {
  const text: Partial<Record<MixAdvice['id'], string>> = {
    over: tr("Пік міксу {value} dBFS, вище за 0. Його тримають заблоковані доріжки або загальна гучність: зменште їх."),
    low: tr("Низькі частоти займають {value}%, більше за {limit}%. Перевірте бас і бочку."),
    high: tr("Високі частоти займають {value}%, більше за {limit}%. Перевірте тарілки й шум."),
    dull: tr("Високих частот лише {value}%, мікс може звучати глухо."),
    squashed: tr("Пік-фактор {value} dB, менше за {limit}: мікс уже сильно стиснутий."),
    peakOk: tr("Пік {value} dBFS: запас для мастера є."),
    balanceOk: tr("Низькі частоти займають {value}%, у межах правила."),
  };
  return text[id]?.replace('{value}', value.toFixed(id === 'low' || id === 'high' || id === 'balanceOk' ? 0 : 1))
    .replace('{limit}', String(limit));
}

function changes(part: MixReport['parts'][number]) {
  const why: Record<MixReason, string> = {
    rumble: tr("зріз нижче {hz} Hz").replace('{hz}', String(part.cut)), mud: tr("менше гулу 250 Hz"),
    harsh: tr("менше різкості 4 kHz"), dull: tr("більше верхів"), voice: tr("місце для голосу 2 kHz"),
  };
  return [...part.reasons.map(key => why[key]),
    part.pressure ? tr("компресор") + ' ' + Math.round(part.pressure * 100) + '%' : '',
    part.space ? tr("простір") + ' ' + Math.round(part.space * 100) + '%' : ''].filter(Boolean).join(', ') || tr("лише рівень");
}
const level = (db: number) => db < -60 ? '−∞' : signed(db);
const panPlace = (pan: number) => pan ? (pan < 0 ? tr("Л") : tr("П")) + Math.round(Math.abs(pan) * 100) : tr("Ц");

function MixResult({ report }: { report: MixReport }) {
  const { before, after, bars, parts, locked, silent } = report;
  const rows = [['LUFS-I', before?.lufs, after.lufs], [tr("Пік, dBFS"), before?.peak, after.peak], [tr("Крест, dB"), before?.crest, after.crest]] as const;
  const number = (v: number | null | undefined) => v === null || v === undefined ? '–' : v.toFixed(1);
  return <div className="card v mm-result">
    <b>{tr("Виміряно · такти ") + bars.join('–')}</b>
    <table className="mm-numbers">
      <thead><tr><th></th><th>{tr("До")}</th><th>{tr("Після")}</th></tr></thead>
      <tbody>{rows.map(([name, a, b]) => <tr key={name}><th>{name}</th><td>{number(a)}</td><td>{number(b)}</td></tr>)}</tbody>
    </table>
    <ul className="mm-changes">{parts.map(part =>
      <li key={part.index} data-mix-part={part.index}><b title={part.name}>{part.name}</b>
        <span>{level(part.volume[0])} → {level(part.volume[1])} dB</span>
        <span>{panPlace(part.pan[0])} → {panPlace(part.pan[1])}</span>
        <small>{changes(part)}</small></li>)}</ul>
    {report.advice.map(item => { const text = advice(item); return text && <p key={item.id} className="mm-note">{text}</p>; })}
    {locked > 0 && <p className="mm-note">{tr("Заблокованих доріжок, які не зміняться: ") + locked}</p>}
    {silent.length > 0 && <p className="mm-note">{tr("Без чутного сигналу, пропущено: ") + silent.join(', ')}</p>}
    <div className="mm-actions">
      <button type="button" disabled={!before} onClick={() => actions.auditionMix(false)}>{"A · " + tr("До")}</button>
      <button type="button" onClick={() => actions.auditionMix(true)}>{"B · " + tr("Після")}</button>
      <button type="button" onClick={actions.stopMastering}>{tr("Стоп")}</button>
    </div>
    <p className="mm-note">{tr("A/B вирівняно за виміряною гучністю; обидва варіанти починаються спочатку.")}</p>
    <div className="mm-actions">
      <button type="button" className="mm-main" id="mixApply" onClick={actions.applyMix}>{tr("Застосувати")}</button>
      <button type="button" id="mixReject" onClick={actions.cancelMix}>{tr("Відхилити")}</button>
    </div>
  </div>;
}

function Mix() {
  const { busy, progress, applied, space, report } = actions.mixView(), spaces = spaceNames();
  return <>
    <div className="mm-fields">
      <GenreSelect disabled={busy} />
      <fieldset className="mm-choice" disabled={busy}><legend>{tr("Простір")}</legend>{mixSpaces.map(key =>
        <button key={key} type="button" data-mix-space={key} aria-pressed={key === space} className={key === space ? 'mm-on' : undefined}
          onClick={() => actions.mixSpace(key)}>{spaces[key]}</button>)}</fieldset>
    </div>
    <p className="mm-note">{tr("Автомікс вимірює кожну доріжку й за сталими правилами ставить рівень, панораму, еквалайзер, компресію та простір. Усе рахується на цьому комп’ютері, без ШІ й кредитів.")}</p>
    <p className="mm-note">{tr("У студії один ревербератор: вибір простору визначає, скільки його отримає кожна роль.")}</p>
    <div className="mm-actions">
      <button type="button" className={report || applied ? undefined : 'mm-main'} id="mixRun" disabled={busy} onClick={actions.runMix}>
        {busy ? tr("Аналіз…") : tr("Зробити автомікс")}</button>
      {busy && <button type="button" onClick={actions.cancelMix}>{tr("Скасувати")}</button>}
      {applied && <button type="button" className="mm-main" onClick={() => actions.mixStep('master')}>{tr("Далі: мастер")}</button>}
      {progress && <progress max={progress.total} value={progress.done} aria-label={tr("Аналіз…")} />}
    </div>
    <p className="mm-note" role="status">{applied ? tr("Автомікс застосовано. Одна дія «Скасувати» поверне все, як було.") : ''}</p>
    {report && <MixResult report={report} />}
  </>;
}

export function MixMaster() {
  // Undo and other edits outside make a prepared result out of date.
  useStudioSelector(view => view);
  const { step } = actions.mixView();
  return <>
    <Stepper step={step} />
    {step === 'parts' ? <Parts /> : step === 'mix' ? <Mix /> : <MasterStep />}
  </>;
}
