import { bridge } from '../bridge';
import type { Outcome } from '../producer';

const { actions, tr } = bridge;

export function ChangeList({ changes }: { changes: Outcome['done'] }) {
  return <ol className="sectionPlan">{changes.map((change, i) =>
    <li key={i} style={{ gridTemplateColumns: '1fr' }}><div>
      <b>{change.title}</b><small>{change.before} → {change.after}</small><small>{change.detail}</small>
    </div></li>)}</ol>;
}

export function NotDone({ title, items }: { title: string; items: string[] }) {
  return items.length > 0 && <>
    <b>{title}</b>
    <ul className="notDone">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
  </>;
}

export function OutcomeReport({ outcome: { done, notDone, steps } }: { outcome: Outcome }) {
  return <>
    <div className="bubble v" id="producerOutcome" role="status">
      {done.length > 0 && <><b>{tr("Зроблено")}</b><ChangeList changes={done} /></>}
      <NotDone title={tr("Не зроблено")} items={notDone} />
    </div>
    {steps.length > 0 && <div className="producerSteps v" id="producerSteps" role="group" aria-label={tr("Що далі")}>
      <b>{tr("Що далі")}</b>
      <div className="row">{steps.map(([id, label]) =>
        <button key={id} type="button" onClick={() => actions.takeStep(id)}>{label}</button>)}</div>
      <small>{tr("Кнопка лише готує наступний крок. Запускаєте його ви.")}</small>
    </div>}
  </>;
}
