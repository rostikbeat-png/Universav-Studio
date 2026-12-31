import { useRef, useState } from 'react';
import { studio } from '../studio';
import { useTask } from '../useTask';
import { Credits, Storage } from './AccountStorage';

const { actions, tr } = studio;

const tabs = [['profile', "Профіль"], ['safety', "Безпека"], ['usage', "Кредити й сховище"], ['data', "Мої дані"]] as const;
type Tab = typeof tabs[number][0];
const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

function Problem({ text }: { text: string }) {
  return <div className="ac-error" role="alert">{tr(text)}</div>;
}

function Profile() {
  const { name, email } = actions.accountView(), [saved, setSaved] = useState(false);
  const { busy, error, run } = useTask(), english = document.documentElement.lang === 'en';
  return <>
    <form className="ac-box" onSubmit={e => {
      e.preventDefault();
      const form = e.currentTarget;
      setSaved(false);
      void run(async () => { await actions.renameUser(value(form, 'name')); setSaved(true); });
    }}>
      <label>{tr("Ім’я")}<input name="name" required maxLength={60} defaultValue={name} autoComplete="nickname" /></label>
      <small>{tr("Його бачать люди, з якими ви ділитеся проєктами.")}</small>
      <div className="ac-line"><button className="primary" disabled={busy}>{tr("Зберегти")}</button>
        <span role="status">{saved && tr("Збережено")}</span></div>
      <Problem text={error} />
    </form>
    <div className="ac-box ac-line"><div className="grow"><b>{tr("Електронна пошта")}</b><small>{email}</small></div></div>
    {actions.headerView().language && <div className="ac-box ac-line"><div className="grow"><b>{tr("Мова")}</b><small>{english ? 'English' : 'Українська'}</small></div>
      <button id="accountLanguage" onClick={actions.accountLanguage}>{english ? 'Українська' : 'English'}</button></div>}
    <button id="logout" onClick={actions.logout}>{tr("Вийти")}</button>
  </>;
}

function Password() {
  const [done, setDone] = useState(false), { busy, error, run } = useTask();
  return <form id="changePassword" className="ac-box" onSubmit={e => {
    e.preventDefault();
    const form = e.currentTarget;
    setDone(false);
    void run(async () => {
      if (value(form, 'password') !== value(form, 'again')) throw Error("Нові паролі не збігаються.");
      await actions.changePassword(value(form, 'old'), value(form, 'password'));
      form.reset();
      setDone(true);
    });
  }}>
    <h3>{tr("Зміна пароля")}</h3>
    <label>{tr("Поточний пароль")}<input type="password" name="old" required maxLength={128} autoComplete="current-password" /></label>
    <label>{tr("Новий пароль · 12–128 символів")}<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
    <label>{tr("Новий пароль ще раз")}<input type="password" name="again" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
    <div className="ac-line"><button className="primary" disabled={busy}>{tr("Змінити пароль")}</button>
      <span role="status">{done && tr("Пароль змінено, інші сеанси завершено.")}</span></div>
    <Problem text={error} />
  </form>;
}

function Safety() {
  const { password, sessions } = actions.accountView(), { busy, error, run } = useTask();
  return <>
    {password ? <Password /> : <p className="ac-box">{tr("Ви входите через Google. Окремого пароля в цій студії немає.")}</p>}
    <section className="ac-box">
      <h3>{tr("Де виконано вхід")}</h3>
      {sessions.map((session, index) => <div className="ac-line" key={index}>
        <div className="grow"><b>{session.device ? tr(session.device) : tr("Невідомий пристрій")}</b>
          <small>{tr("Вхід")} {session.started}{session.google && ' · Google'}</small></div>
        {session.current && <span className="ac-now">{tr("Цей сеанс")}</span>}
      </div>)}
      <button id="endSessions" disabled={busy || sessions.length < 2} onClick={() => void run(actions.endSessions)}>{tr("Завершити інші сеанси")}</button>
      <Problem text={error} />
    </section>
  </>;
}

function Everything() {
  const [state, setState] = useState(''), { busy, error, run } = useTask();
  return <section className="ac-box">
    <h3>{tr("Завантажити все")}</h3>
    <p>{tr("Один ZIP: кожен ваш проєкт окремим файлом JSON разом із записами. Такий файл можна імпортувати назад. Кошик і чужі проєкти не входять.")}</p>
    <div className="ac-line"><button id="exportAll" disabled={busy} onClick={() => void run(async () => {
      const count = await actions.exportEverything((done, total) => setState(tr("Збираю проєкти:") + ` ${done} / ${total}`));
      setState(tr("Готово. Проєктів в архіві:") + ' ' + count);
    })}>{tr("Завантажити ZIP")}</button><span role="status">{!error && state}</span></div>
    <Problem text={error} />
  </section>;
}

function Removal() {
  const { email, password, fresh } = actions.accountView(), [open, setOpen] = useState(false), [typed, setTyped] = useState('');
  const form = useRef<HTMLFormElement>(null), { busy, error, run } = useTask();
  const google = () => run(async () => {
    actions.signInFor('delete');
    location.assign(await actions.googleSignIn());
  });
  return <section className="ac-box ac-danger">
    <h3>{tr("Видалити акаунт")}</h3>
    <p>{tr("Назавжди зникнуть усі ваші проєкти, записи, кошик, запити до продюсера і сеанси. Люди, яким ви дали доступ, теж утратять ці проєкти. Відновити нічого не можна: спершу завантажте ZIP. Резервні копії сервера зберігають ці дані трохи довше, зазвичай близько тижня.")}</p>
    {!open ? <button id="removeAccount" className="ghost danger" onClick={() => setOpen(true)}>{tr("Видалити акаунт…")}</button>
      : !password && !fresh ? <>
        <p>{tr("Щоб підтвердити, що це ви, увійдіть через Google ще раз. Після входу це вікно відкриється знову.")}</p>
        <button disabled={busy} onClick={() => void google()}>{tr("Підтвердити через Google")}</button></>
      : <form ref={form} onSubmit={e => {
        e.preventDefault();
        void run(() => actions.deleteAccount(typed, password ? value(form.current!, 'password') : undefined));
      }}>
        <label>{tr("Для підтвердження введіть")} {email}
          <input name="email" required autoComplete="off" value={typed} onChange={e => setTyped(e.currentTarget.value)} /></label>
        {password && <label>{tr("Пароль")}<input type="password" name="password" required maxLength={128} autoComplete="current-password" /></label>}
        <div className="ac-line"><button className="danger" disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()}>{tr("Видалити назавжди")}</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => setOpen(false)}>{tr("Скасувати")}</button></div>
      </form>}
    <Problem text={error} />
  </section>;
}

export function AccountDialog() {
  const [tab, setTab] = useState(actions.accountView().tab as Tab);
  return <div className="ac-dialog ac-account">
    <nav aria-label={tr("Розділи акаунта")}>{tabs.map(([id, name]) => <button key={id} data-tab={id} className={tab === id ? 'on' : ''}
      aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{tr(name)}</button>)}</nav>
    {tab === 'profile' ? <Profile /> : tab === 'safety' ? <Safety />
      : tab === 'usage' ? <><Storage /><Credits /></> : <><Everything /><Removal /></>}
  </div>;
}
