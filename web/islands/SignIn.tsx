import { useEffect, useRef, useState } from 'react';
import { studio } from '../studio';
import { LanguageButton } from '../LanguageButton';
import { SoundArt } from '../SoundArt';

const { actions, tr } = studio;

function initialError(outcome: string) {
  if (outcome === '#auth-collision')
    return "Для цієї адреси вже є профіль. Увійдіть попереднім способом або виберіть інший обліковий запис. Профілі не об’єднуються автоматично.";
  if (outcome === '#auth-failed' || outcome === '#auth-ok')
    return "Не вдалося завершити вхід через Google. Дозвольте файли cookie для студії та повторіть вхід, вибравши потрібний обліковий запис.";
  return '';
}

export function SignIn() {
  return <div className="gate"><section>
    <div className="row spread">
      <div className="signature">UNIVERSAL / STUDIO <span>0.18 LOCAL</span></div>
      <LanguageButton />
    </div>
    <div className="gateArt"><SoundArt /></div>
    <SignInForm />
  </section></div>;
}

function SignInForm() {
  const { register, publicSite, outcome } = actions.authView();
  const [error, setError] = useState(() => initialError(outcome));
  const [google, setGoogle] = useState<'checking' | 'enabled' | 'disabled' | 'error'>('checking');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let active = true;
    actions.googleEnabled().then(enabled => {
      if (active) setGoogle(enabled ? 'enabled' : 'disabled');
    }, () => { if (active) setGoogle('error'); });
    return () => { active = false; };
  }, []);

  async function submit() {
    if (busy || !form.current) return;
    const data = new FormData(form.current);
    setBusy(true);
    try {
      await actions.signIn({
        email: String(data.get('email')), password: String(data.get('password')),
        ...(register && { name: String(data.get('name')) }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Вхід недоступний. Повторіть спробу за хвилину.");
      setBusy(false);
    }
  }

  async function openGoogle() {
    if (busy || google !== 'enabled') return;
    setBusy(true);
    try {
      const url = await actions.googleSignIn();
      if (form.current?.isConnected) location.assign(url);
    } catch {
      setError("Вхід недоступний. Повторіть спробу за хвилину.");
      setBusy(false);
    }
  }

  return <>
    <h1>{register ? tr("Новий профіль") : tr("Вхід у студію")}</h1>
    <form id="access" ref={form} className="v" onSubmit={e => { e.preventDefault(); void submit(); }}>
      {register && <label>{tr("Ім’я")}<input name="name" required maxLength={60} autoComplete="nickname" /></label>}
      <label>{tr("Електронна пошта")}<input type="email" name="email" required maxLength={254} autoComplete="username" /></label>
      <label>{tr("Пароль · 12–128 символів")}<input type="password" name="password" minLength={12}
        maxLength={128} required autoComplete={register ? 'new-password' : 'current-password'} /></label>
      <div id="authError" role="alert">{tr(error)}</div>
      <button className="primary" disabled={busy}>{register ? tr("Створити профіль") : tr("Увійти")}</button>
    </form>
    <button id="mode" className="ghost" hidden={publicSite} disabled={publicSite || busy}
      onClick={() => actions.authMode(!register)}>
      {register ? tr("Уже є профіль? Увійти") : tr("Зареєструватися")}
    </button>
    {publicSite ? <small>{tr("На публічному сайті нові профілі створюються через підтверджений акаунт Google. Доступ до ШІ визначає адміністратор. Безкоштовні рушії 0.18 працюють лише локально.")}</small>
      : <a className="offlineEntry" href="/offline">{tr("Відкрити без акаунта")}</a>}
    <div className="providers">
      <button id="google" disabled={google !== 'enabled' || busy} aria-describedby="googleHint"
        onClick={openGoogle}>{tr("Продовжити з Google")}</button>
      <small id="googleHint">{{
        checking: tr("Перевірка налаштувань…"),
        enabled: tr("Перший вхід створить профіль. Потрібен інтернет."),
        disabled: tr("Не налаштовано OAuth-клієнт Google або адресу повернення."),
        error: tr("Сервіс входу недоступний."),
      }[google]}</small>
    </div>
    <small>{tr("Проєкти зберігаються на сервері студії. Відновлення пароля недоступне.")}</small>
  </>;
}
