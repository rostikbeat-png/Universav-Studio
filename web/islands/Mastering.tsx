import { useRef } from 'react';
import type { MasterReport, MasterTone } from '../dialogs';
import { studio } from '../studio';

const { actions, tr } = studio;

function MasteringControls() {
  const { chosen, engine, busy, targets, available, enabled, cancelLabel } = actions.masteringControls();
  const names = { stream: tr("Стримінг"), dynamic: tr("Динамічний"), punch: tr("Потужний") };
  return <>
    <div className="masteringControls">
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
    <p className="mutedText">{tr("Весь мікс вимірюється локально. Qwen за вибором отримує лише 7 числових показників, не звук, ноти чи назву.")}</p>
    <div className="flex">
      <button className="primary" id={busy ? undefined : 'masterRun'} disabled={busy} onClick={actions.runMastering}>
        {busy ? tr("Аналіз…") : tr("Розрахувати мастер")}
      </button>
      {busy && <button onClick={actions.cancelMastering}>{cancelLabel}</button>}
      {enabled !== undefined && <button onClick={actions.toggleMastering}>
        {enabled ? tr("Вимкнути мастер") : tr("Увімкнути мастер")}
      </button>}
    </div>
  </>;
}

function MasteringResult({ report }: { report: MasterReport }) {
  const { model, before, after, plan, limits } = report;
  const inputs = useRef<Partial<Record<keyof MasterTone, HTMLInputElement | null>>>({});
  const value = (key: keyof MasterTone) => inputs.current[key]?.valueAsNumber ?? NaN;
  const tone = (): MasterTone => ({
    low: value('low'), mid: value('mid'), high: value('high'),
    ratio: value('ratio'), threshold: value('threshold'),
  });
  const rows = { lufs: 'LUFS-I', peak: tr("Пік, dBFS"), crest: tr("Крест, dB"), dynamic: tr("Розкид RMS, dB"),
    low: 'Low %', mid: 'Mid %', high: 'High %' };
  const labels = { low: '120 Hz', mid: '850 Hz', high: '4.5 kHz', ratio: tr("Компресія"), threshold: tr("Поріг") };
  return <div className="card v">
    <b>{tr("Виміряно · ") + model}</b>
    <table className="masterMetrics">
      <thead><tr><th></th><th>{tr("До")}</th><th>{tr("Після")}</th></tr></thead>
      <tbody>{(Object.keys(rows) as (keyof typeof rows)[]).map(key =>
        <tr key={key}><th>{rows[key]}</th><td>{before[key]}</td><td>{after[key]}</td></tr>)}</tbody>
    </table>
    <p className="mutedText">{tr("Ціль: ") + report.target + ' LUFS · ' +
      tr("безпечний пік ≤ −2.5 dBFS; ціль гучності може не досягатися без втрати динаміки.")}</p>
    {report.overloaded && <p className="warn">{tr("Сигнал до вихідного захисту перевантажений. Мастер не відновлює вже спотворений звук; перевір фейдери.")}</p>}
    <div className="masterEq">
      {(Object.keys(labels) as (keyof MasterTone)[]).map(key =>
        <div key={key}>
          <small>{labels[key]}</small>
          <b><input ref={el => { inputs.current[key] = el; }} type="number" step="0.1" className="masterParam"
            data-master-param={key} min={limits[key].minimum} max={limits[key].maximum}
            defaultValue={plan[key]} aria-label={labels[key]} /></b>
        </div>)}
      <div><small>{tr("Підсилення")}</small><b>{plan.gain} dB</b></div>
    </div>
    <button onClick={() => actions.refineMastering(tone())}>{tr("Перерахувати параметри")}</button>
    <div className="flex">
      <button onClick={() => actions.auditionMastering(false)}>{"A · " + tr("До")}</button>
      <button onClick={() => actions.auditionMastering(true)}>{"B · " + tr("Після")}</button>
      <button onClick={actions.stopMastering}>{tr("Стоп")}</button>
    </div>
    <small>{tr("A/B вирівняно за виміряною гучністю; обидва варіанти починаються спочатку.")}</small>
    <div className="flex">
      <button className="primary" id="masterApply" onClick={() => actions.applyMastering(tone())}>{tr("Застосувати")}</button>
      <button id="masterReject" onClick={actions.cancelMastering}>{tr("Відхилити")}</button>
    </div>
  </div>;
}

export function MasteringDialog() {
  const report = actions.masteringReport();
  return <>
    <MasteringControls />
    {report && <MasteringResult report={report} />}
    <small className="mutedText">{tr("LUFS-I: локальна оцінка K-weighted; пік семплів, не true peak. Наявні FX збережені. Обмеження піку перевіряється повним рендером, а не brickwall-лімітером. Після змін міксу повтори мастеринг.")}</small>
  </>;
}
