import { useRef } from 'react';
import type { MasterReport, MasterTone } from '../dialogs';
import type { ToneMatch } from '../mix-master';
import { nativeChange } from '../nativeChange';
import { studio } from '../studio';
import { BandGains, GenreSelect, genreNames } from './MixParts';

const { actions, tr } = studio;

function ToneTarget() {
  const { match, amount, reference, busy } = actions.masteringControls();
  const names: Record<ToneMatch, string> = {
    genre: tr("Крива жанру"), reference: tr("Файл-референс"), none: tr("Лише обережні правила"),
  };
  return <>
    <div className="mm-fields">
      <label>{tr("Тембр за")} <select id="masterMatch" value={match} disabled={busy}
        onChange={e => actions.masterMatch(e.currentTarget.value as ToneMatch)}>
        {(['genre', 'reference', 'none'] as const).map(key => <option key={key} value={key}>{names[key]}</option>)}
      </select></label>
      {match === 'genre' && <GenreSelect disabled={busy} />}
      {match === 'reference' && <label>{tr("Файл")} <input id="masterReference" type="file" accept="audio/*" disabled={busy}
        onChange={e => { const file = e.currentTarget.files?.[0]; if (file) actions.masterReference(file); }} /></label>}
      {match !== 'none' && <label>{tr("Сила корекції")} <input id="masterAmount" type="range" min="0.1" max="1" step="0.1" disabled={busy}
        defaultValue={amount} ref={nativeChange(value => actions.masterAmount(Number(value)), amount)} />
        <output>{Math.round(amount * 100)}%</output></label>}
    </div>
    {match === 'reference' && reference && <p className="mm-note">{reference.name + ' · ' + reference.lufs + ' LUFS · ' +
      tr("пік") + ' ' + reference.peak + ' dBFS. ' + tr("З референсу береться лише баланс частот, не звук і не гучність.")}</p>}
    {match === 'genre' && <p className="mm-note">{tr("Крива жанру: наша оцінка звичного балансу, а не виміри чужих записів.")}</p>}
  </>;
}

function MasteringControls({ ready }: { ready: boolean }) {
  const { chosen, engine, busy, targets, available, enabled, cancelLabel } = actions.masteringControls();
  const names = { stream: tr("Стримінг"), dynamic: tr("Динамічний"), punch: tr("Потужний") };
  return <>
    <div className="mm-fields">
      <label>{tr("Ціль")} <select id="masterTarget" value={chosen}
        onChange={e => actions.masterTarget(e.currentTarget.value as typeof chosen)}>
        {(['stream', 'dynamic', 'punch'] as const).map(key =>
          <option key={key} value={key}>{names[key]} · {targets[key]} LUFS</option>)}
      </select></label>
      <label>{tr("Режим")} <select id="masterEngine" value={engine}
        onChange={e => actions.masterEngine(e.currentTarget.value as typeof engine)}>
        <option value="rules">{tr("Локальний автоматичний")} · 0 {tr("кр.")}</option>
        <option value="qwen" disabled={!available}>Qwen3 4B · 1 {tr("кр.")}{!available && ' · ' + tr("недоступно")}</option>
      </select></label>
    </div>
    {engine === 'rules' ? <ToneTarget /> :
      <p className="mm-note">{tr("Весь мікс вимірюється локально. Qwen за вибором отримує лише 7 числових показників, не звук, ноти чи назву.")}</p>}
    <div className="mm-actions">
      <button className={ready ? undefined : 'mm-main'} id={busy ? undefined : 'masterRun'} disabled={busy} onClick={actions.runMastering}>
        {busy ? tr("Аналіз…") : tr("Розрахувати мастер")}
      </button>
      {busy && <button onClick={actions.cancelMastering}>{cancelLabel}</button>}
      {enabled !== undefined && <button onClick={actions.toggleMastering}>
        {enabled ? tr("Вимкнути мастер") : tr("Увімкнути мастер")}
      </button>}
    </div>
  </>;
}

// The most a master can add, see run() in src/mastering.js.
const limitOfGain = 8;

function MasteringResult({ report }: { report: MasterReport }) {
  const { model, before, after, plan, limits, target, cut, ceiling, gains, compared } = report;
  const inputs = useRef<Partial<Record<keyof MasterTone, HTMLInputElement | null>>>({});
  const value = (key: keyof MasterTone) => inputs.current[key]?.valueAsNumber ?? NaN;
  const tone = (): MasterTone => ({
    low: value('low'), mid: value('mid'), high: value('high'),
    ratio: value('ratio'), threshold: value('threshold'),
  });
  const rows = { lufs: 'LUFS-I', peak: tr("Пік, dBFS"), crest: tr("Крест, dB"), dynamic: tr("Розкид RMS, dB"),
    low: 'Low %', mid: 'Mid %', high: 'High %' };
  const labels = { low: '120 Hz', mid: '850 Hz', high: '4.5 kHz', ratio: tr("Компресія"), threshold: tr("Поріг") };
  const missed = Math.abs(after.lufs - target) > .5;
  return <div className="card v mm-result">
    <b>{tr("Виміряно · ") + model}</b>
    <table className="mm-numbers">
      <thead><tr><th></th><th>{tr("До")}</th><th>{tr("Після")}</th></tr></thead>
      <tbody>{(Object.keys(rows) as (keyof typeof rows)[]).map(key =>
        <tr key={key}><th>{rows[key]}</th><td>{before[key]}</td><td>{after[key]}</td></tr>)}</tbody>
    </table>
    <p className={missed ? 'mm-note mm-warn' : 'mm-note'}>{missed
      ? (plan.gain >= limitOfGain
        ? tr("Ціль {target} LUFS не досягнуто: вийшло {after}. Мастер додає щонайбільше 8 dB, тому підніміть фейдери міксу.")
        : tr("Ціль {target} LUFS не досягнуто: вийшло {after}. Гучніше мікс втратив би динаміку або перевищив безпечний пік."))
        .replace('{target}', String(target)).replace('{after}', String(after.lufs))
      : tr("Ціль {target} LUFS досягнуто.").replace('{target}', String(target))}</p>
    <p className="mm-note">{cut
      ? tr("Плавний лімітер притишує найвищі піки приблизно на {cut} dB, до {ceiling} dBFS.")
        .replace('{cut}', String(cut)).replace('{ceiling}', String(ceiling))
      : tr("Плавному лімітеру тут нічого притишувати.")}</p>
    {report.overloaded && <p className="mm-note mm-warn">{tr("Сигнал до вихідного захисту перевантажений. Мастер не відновлює вже спотворений звук; перевір фейдери.")}</p>}
    {compared && (gains
      ? <BandGains gains={gains} title={tr("Тембр ближче до: ") + (compared.genre ? genreNames()[compared.genre] : compared.name)} />
      : <p className="mm-note">{tr("Баланс частот уже близький до вибраного, еквалайзер не потрібен.")}</p>)}
    <details className="mm-details">
      <summary>{tr("Параметри вручну")}</summary>
      <div className="mm-params">
        {(Object.keys(labels) as (keyof MasterTone)[]).map(key =>
          <label key={key}><small>{labels[key]}</small>
            <input ref={el => { inputs.current[key] = el; }} type="number" step="0.1"
              data-master-param={key} min={limits[key].minimum} max={limits[key].maximum}
              defaultValue={plan[key]} aria-label={labels[key]} /></label>)}
        <div><small>{tr("Підсилення")}</small><b>{plan.gain} dB</b></div>
      </div>
      <button onClick={() => actions.refineMastering(tone())}>{tr("Перерахувати параметри")}</button>
    </details>
    <div className="mm-actions">
      <button onClick={() => actions.auditionMastering(false)}>{"A · " + tr("До")}</button>
      <button onClick={() => actions.auditionMastering(true)}>{"B · " + tr("Після")}</button>
      <button onClick={actions.stopMastering}>{tr("Стоп")}</button>
    </div>
    <p className="mm-note">{tr("A/B вирівняно за виміряною гучністю; обидва варіанти починаються спочатку.")}</p>
    <div className="mm-actions">
      <button className="mm-main" id="masterApply" onClick={() => actions.applyMastering(tone())}>{tr("Застосувати")}</button>
      <button id="masterReject" onClick={actions.cancelMastering}>{tr("Відхилити")}</button>
    </div>
  </div>;
}

export function MasterStep() {
  const report = actions.masteringReport();
  return <>
    <MasteringControls ready={!!report} />
    {report && <MasteringResult report={report} />}
    <p className="mm-note">{tr("LUFS-I: локальна оцінка. Пік рахується за семплами, це не true peak, тому стеля має запас 2.5 dB. Ваші ефекти збережено. Після змін міксу повторіть мастеринг.")}</p>
  </>;
}
