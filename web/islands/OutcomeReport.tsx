import { bridge } from '../bridge';
import type { Outcome } from '../producer';

const { tr } = bridge;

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

export function OutcomeReport({ outcome: { done, notDone } }: { outcome: Outcome }) {
  return <div className="bubble v" id="producerOutcome" role="status">
    {done.length > 0 && <><b>{tr("Зроблено")}</b><ChangeList changes={done} /></>}
    <NotDone title={tr("Не зроблено")} items={notDone} />
  </div>;
}
