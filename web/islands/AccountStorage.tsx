import { EngineStatus } from '../EngineStatus';
import { bridge } from '../bridge';
import { IconButton } from '../StudioIcon';

const { actions, tr } = bridge;

export function Credits() {
  const { remaining, daily, reset, shared, provider, reason, engines, disabled, cost } = actions.creditsView();
  return <div className="allowance">
    <div className="flex spread">
      <b>{shared ? tr("Ваші кредити ·") : tr("Кредити ·")} {remaining} / {daily}</b>
      <IconButton name="activity" label={tr("Оновити")} onClick={actions.refreshProjects} />
    </div>
    <progress value={remaining} max={daily || 1} />
    <small>{tr("Оновлення")} {reset} {tr("· місцевий час")}</small>
    {shared && <small>{provider === 'free' ? tr("Спільні запити безкоштовних рушіїв ·") : tr("Загальні запити GPT ·")} {shared.remaining} / {shared.limit} · {tr("Оновлення")} {shared.reset}</small>}
    {provider === 'openai' ? <small>{tr("GPT API доступний за окремою згодою. Ліміти студії не є оплатою API.")}</small>
      : provider === 'free' ? <small>{tr("Безкоштовні рушії використовують окремі ліміти постачальників і кредити студії. Стан налаштування не гарантує успішний запит. Платні моделі не підставляються.")}</small>
      : reason && <small>{reason}</small>}
    <EngineStatus engines={engines} expanded />
    <button className="audit" disabled={disabled} onClick={actions.analyzeArrangement}>
      {tr("Аналіз аранжування · ") + cost + tr(" кр.")}
    </button>
    <small>{tr("Сервер · без ШІ. Правки, правила й експорт безкоштовні.")}</small>
  </div>;
}

export function AccountStorage() {
  const storage = actions.storageView();
  return <details className="homeDetails">
    <summary>{tr("Акаунт і кредити")}</summary>
    <div className="overview">
      <section>
        <small>{tr("СХОВИЩЕ НА ЦЬОМУ ПК")}</small>
        <h2>{storage.usedMB} / {storage.capacityMB} {tr("МіБ")}</h2>
        <progress value={storage.used} max={storage.capacity} />
        <small>{storage.count} {tr("/ 64 проєкти · до 32 МіБ із вкладеним аудіо на запит")}</small>
      </section>
      <Credits />
    </div>
  </details>;
}
