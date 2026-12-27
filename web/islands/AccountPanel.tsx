import { bridge } from '../bridge';
import { AccountStorage } from './AccountStorage';

const { actions, tr } = bridge;

export function AccountPanel() {
  const { name, email, listState, pending } = actions.accountView();
  return <>
    <div className="homeAccount">
      <div><b>{name}</b><small>{email}</small></div>
      <button id="logout" className="ghost" onClick={actions.logout}>{tr("Вийти")}</button>
    </div>
    {pending.map(project => <div key={project.id} className="row warn">
      <b className="grow">{tr("Не збережено ·")} {project.name}</b>
      <button onClick={() => actions.rescueProject(project.id, false)}>{tr("Резервна копія JSON")}</button>
      <button onClick={() => actions.rescueProject(project.id, true)}>{tr("Відкинути зміни")}</button>
    </div>)}
    <AccountStorage />
    {listState === 'loading' && <small role="status">{tr("Завантажую проєкти…")}</small>}
    {listState === 'error' && <p className="warn" role="alert">
      {tr("Не вдалося оновити список. Попередні дані збережено. Натисни Оновити.")}
    </p>}
  </>;
}
