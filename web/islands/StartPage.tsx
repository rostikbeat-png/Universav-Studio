import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { studio } from '../studio';
import { LanguageButton } from '../LanguageButton';
import { StudioIcon } from '../StudioIcon';
import { Brand } from './HomeBar';
import { PictureLine, StudioPicture } from './StudioPicture';

const { actions, tr } = studio;

const parts = [
  ['sparkles', "Продюсер у чаті", "Опишіть ідею або попросіть змінити частину. Спершу ви слухаєте варіант, потім приймаєте його. Моделі ШІ працюють, якщо їх увімкнув власник сервера. Без ШІ студія працює завжди."],
  ['studio', "Студія", "Доріжки, кліпи, ноти, сітка ударних, ефекти, мікшер і мастеринг в одному вікні. Кожну ноту можна змінити вручну."],
  ['mic', "Власні записи", "Запишіть голос із мікрофона або додайте аудіофайл. Запис зберігається разом із проєктом."],
  ['export', "Експорт", "WAV 16, 24 або 32 біт, окремі доріжки в ZIP, MIDI та файл проєкту зі звуками."],
] as const;

function initialError(outcome: string) {
  if (outcome === '#auth-collision')
    return "Для цієї адреси вже є профіль. Увійдіть попереднім способом або виберіть інший обліковий запис. Профілі не об’єднуються автоматично.";
  if (outcome === '#auth-failed' || outcome === '#auth-ok')
    return "Не вдалося завершити вхід через Google. Дозвольте файли cookie для студії та повторіть вхід, вибравши потрібний обліковий запис.";
  return '';
}

// The page of a visitor who is not signed in. The form is a part of it, not a separate page.
export function StartPage() {
  const { publicSite } = actions.authView();
  function begin(register: boolean, wish?: number) {
    actions.signInFor(wish !== undefined ? `wish-${wish}` : register ? 'new' : undefined);
    actions.authMode(register);
    const form = document.getElementById('access') as HTMLFormElement;
    form.scrollIntoView({ block: 'center' });
    form.querySelector('input')!.focus({ preventScroll: true });
  }
  return <div className="hm-start">
    <header className="hm-bar">
      <Brand />
      <div className="hm-barTools"><LanguageButton /><button onClick={() => begin(false)}>{tr("Увійти")}</button></div>
    </header>
    <main>
      <section className="hm-hero">
        <div className="hm-pitch">
          <h1>{tr("Музична студія у браузері")}</h1>
          <p>{tr("Опишіть ідею словами, отримайте ноти на доріжках і доведіть трек до готового файлу.")}</p>
          <div className="hm-begin">
            <button id="begin" className="primary" onClick={() => begin(true)}>{tr("Створити проєкт")}</button>
            {!publicSite && <a className="offlineEntry" href="/offline">{tr("Спробувати без акаунта")}</a>}
          </div>
          <h2>{tr("Або почніть із побажання")}</h2>
          <ul>{actions.startWishes().map((wish, i) => <li key={i}>
            {publicSite ? <button onClick={() => begin(true, i)}>{wish}</button> : <a href={'/offline#wish-' + i}>{wish}</a>}</li>)}</ul>
        </div>
        <SignInForm />
      </section>
      <Demo />
      <section className="hm-parts">{parts.map(([icon, title, text]) => <div key={title}>
        <StudioIcon name={icon} size={18} /><h2>{tr(title)}</h2><p>{tr(text)}</p></div>)}</section>
    </main>
  </div>;
}

// The picture of the studio plays: a real beat, the notes of the drawing and a playhead over them.
function Demo() {
  const demo = actions.demoView(), { publicSite } = actions.authView();
  useLayoutEffect(() => actions.timelineDrawn(null));
  return <figure className="hm-demo">
    <div className="hm-frame">
      <button id="demoPlay" onClick={actions.playDemo}><StudioIcon name={demo.playing ? 'stop' : 'play'} size={15} />
        {demo.playing ? tr("Зупинити") : tr("Послухати біт")}</button>
      <div className="hm-stage"><StudioPicture demo={demo} /><PictureLine demo={demo} /></div>
    </div>
    <figcaption>{tr("Цей біт склала студія без ШІ. На малюнку ті самі ноти, що звучать.")}
      {!publicSite && <a href="/offline#beat">{tr("Відкрити цей біт у студії")}</a>}</figcaption>
  </figure>;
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

  return <section className="hm-access" aria-label={tr("Вхід у студію")}>
    <h2>{register ? tr("Новий профіль") : tr("Вхід у студію")}</h2>
    <form id="access" ref={form} onSubmit={e => { e.preventDefault(); void submit(); }}>
      {register && <label>{tr("Ім’я")}<input name="name" required maxLength={60} autoComplete="nickname" /></label>}
      <label>{tr("Електронна пошта")}<input type="email" name="email" required maxLength={254} autoComplete="username" /></label>
      <label>{tr("Пароль · 12–128 символів")}<input type="password" name="password" minLength={12}
        maxLength={128} required autoComplete={register ? 'new-password' : 'current-password'} /></label>
      <div id="authError" className="ac-error" role="alert">{tr(error)}</div>
      <button className="primary" disabled={busy}>{register ? tr("Створити профіль") : tr("Увійти")}</button>
    </form>
    <button id="mode" className="ghost" hidden={publicSite} disabled={publicSite || busy}
      onClick={() => actions.authMode(!register)}>
      {register ? tr("Уже є профіль? Увійти") : tr("Зареєструватися")}
    </button>
    {/* Only the public site cannot do without it, so only there a visitor reads why it does not work. */}
    {(publicSite || google === 'enabled') && <>
      <button id="google" disabled={google !== 'enabled' || busy} aria-describedby="googleHint"
        onClick={openGoogle}>{tr("Продовжити з Google")}</button>
      <small id="googleHint">{{
        checking: tr("Перевірка налаштувань…"),
        enabled: tr("Перший вхід створить профіль. Потрібен інтернет."),
        disabled: tr("Не налаштовано OAuth-клієнт Google або адресу повернення."),
        error: tr("Сервіс входу недоступний."),
      }[google]}</small>
    </>}
    {publicSite && <small>{tr("На публічному сайті нові профілі створюються через підтверджений акаунт Google. Доступ до ШІ визначає адміністратор. Безкоштовні рушії 0.18 працюють лише локально.")}</small>}
    <small>{tr("Проєкти зберігаються на сервері студії. Відновлення пароля недоступне.")}</small>
  </section>;
}
