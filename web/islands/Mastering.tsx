import { bridge } from '../bridge';

const { actions, tr } = bridge;

export function MasteringControls() {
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
