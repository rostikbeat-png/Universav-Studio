import { useRef, useState } from 'react';
import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

// Everybody can give away a copy. The owner of a project on the server also chooses its editors.
export function ShareDialog() {
  const { hosted, members } = actions.shareDialog();
  const address = useRef<HTMLInputElement>(null);
  return <>
    <button className="ghost" onClick={actions.projectFile}>
      <StudioIcon name="export" size={16}/><span>{tr("Проєкт зі звуками · JSON")}</span>
    </button>
    {!hosted && <small>{tr("Інший користувач може імпортувати цю копію. Спільне редагування доступне на локальному сервері.")}</small>}
    {members && <>
      <p>{tr("Редактор отримає весь проєкт із записами у своєму акаунті на цьому сервері. Зміни оновлюються під час паузи. Одночасні правки не об’єднуються.")}</p>
      <div className="row">
        <input type="email" placeholder="Email" id="memberEmail" className="grow" ref={address}/>
        <button className="primary" onClick={() => actions.shareWith('invite', address.current!.value)}>{tr("Додати редактора")}</button>
      </div>
      {members.map(({ email }) => <div className="row" key={email}>
        <b className="grow">{email}</b>
        <button onClick={() => actions.shareWith('revoke', email)}>{tr("Закрити доступ")}</button>
      </div>)}
    </>}
  </>;
}

// Closing the dialog cancels the render: the answer of the server is then ignored.
export function VstDialog() {
  const { names, kinds } = actions.vstDialog();
  const plugin = useRef<HTMLSelectElement>(null), kind = useRef<HTMLSelectElement>(null);
  const [busy, setBusy] = useState(false);
  if (!names.length)
    return tr("Запусти Start-VST3.cmd для локального рендера в Windows. Потрібні Python 3.12, Pedalboard і встановлені VST3 у Common Files.");
  const render = async () => {
    setBusy(true);
    await actions.renderVst(+plugin.current!.value, kind.current!.value);
    setBusy(false);
  };
  return <>
    <p>{tr("Рендер із початковим пресетом на нову аудіодоріжку. До 110 с разом із затуханням. Оригінал буде вимкнено.")}</p>
    <label>VST3<select id="nativePlugin" ref={plugin}>
      {names.map((name, index) => <option key={index} value={index}>{name}</option>)}
    </select></label>
    <select id="nativeMode" ref={kind}>
      {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <button className="primary" id="nativeRender" disabled={busy} onClick={render}>{busy ? tr("Обробка…") : tr("Рендер")}</button>
  </>;
}

// Counts of the saved version, paid with one credit.
export function ArrangementReport() {
  const { active, total, empty, bars, master, high } = actions.arrangementReport();
  return <div className="v">
    <h3>{active} {tr("з")} {total} {tr("доріжок активні")}</h3>
    <p>{tr("Порожні такти:")} {empty} {tr("з")} {bars}{tr(". Майстер:")} {master}{tr("%. Фейдери вище 100%:")} {high}.</p>
    <small>{tr("Розраховано за подіями, M/S та фейдерами збереженої версії. Аудіосигнал і піки не вимірюються.")}</small>
  </div>;
}

// Two tabs changed one project. The notice stays until the user closes it.
export function SaveNotice() {
  const { original, copy, removed } = actions.saveNotice();
  return <>
    <b>{tr("Проєкт змінено в іншій вкладці")}</b>
    <p>
      {tr("Обидві версії збережено. Зміни з іншої вкладки:")} «{original}»{removed && tr(" (у кошику)")}.{' '}
      {tr("Зміни з цієї вкладки:")} «{copy}».
    </p>
    <button className="primary" onClick={actions.closeSaveNotice}>{tr("Зрозуміло")}</button>
  </>;
}
