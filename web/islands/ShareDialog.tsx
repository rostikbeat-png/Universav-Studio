import { useRef, useState } from 'react';
import type { Role } from '../home';
import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';
import { useTask } from '../useTask';

const { actions, tr } = studio;

function RoleSelect({ value, label, disabled, onChange }: { value: Role; label: string; disabled?: boolean; onChange: (role: Role) => void }) {
  return <select aria-label={label} value={value} disabled={disabled} onChange={e => onChange(e.currentTarget.value as Role)}>
    <option value="listener">{tr("Слухач")}</option>
    <option value="editor">{tr("Редактор")}</option>
  </select>;
}

function Members({ members }: { members: { name: string; email: string; role: Role }[] }) {
  const address = useRef<HTMLInputElement>(null), [role, setRole] = useState<Role>('listener');
  const { busy, error, run } = useTask();
  return <>
    <form className="ac-invite" onSubmit={e => {
      e.preventDefault();
      void run(async () => {
        await actions.changeShare('invite', address.current!.value, role);
        address.current!.value = '';
      });
    }}>
      <label className="grow">{tr("Електронна пошта людини з акаунтом у цій студії")}
        <input type="email" id="memberEmail" ref={address} required maxLength={254} autoComplete="off" /></label>
      <RoleSelect value={role} label={tr("Роль")} disabled={busy} onChange={setRole} />
      <button className="primary" disabled={busy}>{tr("Надати доступ")}</button>
    </form>
    <div className="ac-error" role="alert">{tr(error)}</div>
    <small>{tr("Слухач відкриває, слухає і може зробити свою копію, але нічого не змінює. Редактор змінює проєкт разом із записами. Одночасні правки не об’єднуються.")}</small>
    <h3>{tr("Хто має доступ")}</h3>
    {members.map(member => <div className="ac-line" key={member.email} data-member={member.email}>
      <div className="grow"><b>{member.name}</b><small>{member.email}</small></div>
      <RoleSelect value={member.role} label={tr("Роль") + ' · ' + member.email} disabled={busy}
        onChange={next => void run(() => actions.changeShare('role', member.email, next))} />
      <button className="ghost danger" disabled={busy}
        onClick={() => void run(() => actions.changeShare('revoke', member.email))}>{tr("Закрити доступ")}</button>
    </div>)}
    {!members.length && <p className="ac-quiet">{tr("Лише ви.")}</p>}
  </>;
}

// Everybody can give away a copy. The owner of a project on the server also chooses who may open it.
export function ShareDialog() {
  const { hosted, listed, id, role, ownerName, members } = actions.shareDialog();
  if (role) return <div className="ac-dialog">
    <p>{tr("Власник:")} <b>{ownerName}</b>. {role === 'listener'
      ? tr("Ви слухач: можна відкривати, слухати й робити копії. Зміни сервер не прийме.")
      : tr("Ви редактор: можна змінювати проєкт. Видалити його чи змінити доступ може лише власник.")}</p>
    <div className="ac-line">
      <button className="primary" onClick={() => void actions.projectAction(id!, 'copy')}>{tr("Зробити копію")}</button>
      <button className="ghost danger" onClick={() => void actions.leaveProject(id!)}>{tr("Вийти з проєкту")}</button>
    </div>
  </div>;
  return <div className="ac-dialog">
    {members ? <Members members={members} />
      : <p>{hosted ? tr("Проєкт ще не збережено на сервері. Можна передати його копію файлом.")
        : tr("Інший користувач може імпортувати цю копію. Спільний доступ працює лише на сервері студії.")}</p>}
    <button onClick={() => listed ? void actions.projectAction(id!, 'json') : actions.projectFile()}><StudioIcon name="export" size={16} /><span>{tr("Проєкт зі звуками · JSON")}</span></button>
  </div>;
}

export function ListenOnly() {
  return <><span>{tr("Лише для слухання. Зміни не зберігаються.")}</span>
    <button onClick={() => void actions.copyOpenProject()}>{tr("Зробити копію")}</button></>;
}
