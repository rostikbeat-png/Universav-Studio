import { studio, useStudioSelector } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { SoundTarget } from './SoundFilters';

const { actions, tr } = studio;
type View = ReturnType<typeof actions.onlineView>;

export function SoundTabs() {
  const mode = actions.soundMode();
  return <div className="soundModes" aria-label={tr("Джерело бібліотеки")}>
    {(['local', 'online'] as const).map(key =>
      <button key={key} className={mode === key ? 'on' : 'ghost'} data-sound-mode={key}
        aria-pressed={mode === key} onClick={() => actions.setSoundMode(key)}>
        {key === 'local' ? tr("Локальні") : tr("Онлайн")}
      </button>)}
  </div>;
}

export function OnlineCard({ s, index: i }: { s: View; index: number }) {
  const e = s.items[i];
  const valid = e.available && !s.busy;
  return <article className="remoteSound">
    <div className="remoteTop"><span className="remoteBadge">{e.source.toUpperCase()}</span><b title={e.name}>{e.name}</b></div>
    {e.details && <small>{e.details}</small>}
    <small className="remoteCredit">{e.creator || tr("Автор не вказаний")} · {e.licenseUrl ?
      <a href={e.licenseUrl} target="_blank" rel="noopener noreferrer">{e.license}</a> : e.license} · <a
      href={e.sourceUrl} target="_blank" rel="noopener noreferrer" title={tr("Оригінальна сторінка")}>{tr("Джерело")}</a></small>
    <div className="remoteActions">
      <IconButton name={e.active ? 'stop' : 'play'} extra="remotePreview" disabled={!valid && !e.active}
        label={e.active ? tr("Зупинити прослуховування") : tr("Прослухати")}
        onClick={e.active ? actions.stopSound : () => actions.previewOnline(i)} />
      <button className="ghost remoteKeys" disabled={!valid || s.importing} onClick={() => actions.importOnline(i, true)}>
        <StudioIcon name="keys" size={16} /><span>{tr("Семплер")}</span></button>
      <button className="remoteClip" disabled={!valid || s.importing} onClick={() => actions.importOnline(i, false)}>
        <StudioIcon name="plus" size={16} /><span>{tr("Кліп")}</span></button>
    </div>
    {!e.available ? <small>{tr("Лише сторінка джерела")}</small> : e.loading && <small>{tr("Завантаження аудіо…")}</small>}
  </article>;
}

function OnlineResults({ s }: { s: View }) {
  const open = s.source === 'openverse';
  return <>
    <div id="sounds" className="onlineSounds" aria-live="polite">
      {s.importing && <div className="onlineMessage" role="status">{tr("Додавання аудіо до проєкту…")}</div>}
      {s.busy ? <div className="onlineMessage" role="status">{tr("Пошук звуків…")}</div>
        : !s.error && (!s.done ? <div className="onlineMessage"><b>{tr("Знайдіть свій звук")}</b>
          <small>{open ? tr("Наприклад: rain, thunder, footsteps") : tr("Введіть інструмент або натисніть «Знайти», щоб переглянути каталог.")}</small></div>
          : !s.items.length && <div className="onlineMessage">{tr("Нічого не знайдено. Спробуйте інший запит або каталог.")}</div>)}
      {s.error && <div role="alert" className="onlineMessage error">{tr(s.error)}</div>}
      {s.notice && <small className="remoteNotice">{open ? tr("Лише короткі звукові ефекти CC0 з перевіреними метаданими. Лічильник провайдера не враховує додаткову фільтрацію. Перегляд і додавання в Openverse недоступні.") : s.notice}</small>}
      {s.done && <div className="remoteCount">{open && tr("За даними провайдера:") + " "}{s.total ?? s.items.length} {tr("результатів")}{s.q && " · " + s.q}</div>}
      <div className="remoteGrid">{s.items.map((e, i) => <OnlineCard key={e.id} s={s} index={i} />)}</div>
    </div>
    <div id="remotePages" className="onlinePages">{s.done && <>
      <IconButton name="left" label={tr("Назад")} disabled={s.busy || s.page <= 1} onClick={() => actions.searchOnline(s.page - 1)} />
      <span>{s.page} / {s.pages}</span>
      <IconButton name="right" label={tr("Далі")} disabled={s.busy || s.page >= s.pages} onClick={() => actions.searchOnline(s.page + 1)} />
    </>}</div>
  </>;
}

export function OnlineRail() { return <OnlinePanel rail />; }

export function OnlinePanel({ rail = false }: { rail?: boolean }) {
  const hosted = useStudioSelector(snapshot => snapshot.hosted, snapshot => snapshot.hosted);
  if (!hosted) return <div id="sounds" className="onlineOffline">
    <b>{tr("Онлайн-бібліотека потребує локального сервера")}</b>
    <p>{tr("Запустіть Start-Local.cmd і увійдіть у профіль. Локальні звуки та імпорт файлів працюють без інтернету.")}</p>
    <button onClick={() => actions.setSoundMode('local')}>{tr("Локальні звуки")}</button>
  </div>;
  const s = actions.onlineView();
  const quick = {
    vcsl: ['piano', 'strings', 'winds', 'clap'], stargate: ['kick', 'snare', 'hihat', 'fx'],
    openverse: ['rain', 'wind', 'footsteps'],
  }[s.source];
  return <>
    <div className={rail ? 'onlineControls railOnline' : 'onlineControls'}>
      <select aria-label={tr("Онлайн-каталог")} value={s.source} onChange={e => actions.selectSource(e.currentTarget.value)}>
        <option value="vcsl">VCSL · {tr("Інструменти")}</option>
        <option value="stargate">Stargate · {tr("Барабани та FX")}</option>
        <option value="openverse">Openverse · {tr("Звукові ефекти")}</option>
      </select>
      <form className="onlineSearch" onSubmit={e => { e.preventDefault(); actions.searchOnline(); }}>
        <input id="remoteSearch" aria-label={tr("Пошук звуків в інтернеті")} type="search" maxLength={80}
          placeholder={s.source === 'openverse' ? 'rain, wind, footsteps' : s.source === 'stargate' ? 'kick, snare, noise' : 'piano, clap, cello'}
          defaultValue={s.draft} onInputCapture={e => actions.onlineDraft(e.currentTarget.value)} />
        <button id="remoteSubmit" className="primary" disabled={s.busy}>{tr("Знайти")}</button>
      </form>
      <div className="remoteQuick">{quick.map(q => <button key={q} className="tiny" onClick={() => actions.quickSearch(q)}>{q}</button>)}</div>
      <small className="catalogAbout">{s.source === 'openverse' ?
        tr("Індекс Openverse: лише позначені CC0 звуки. Перевіряйте ліцензію на оригінальній сторінці. Студія використовує Openverse, але не схвалена та не сертифікована ним.") :
        tr("Віддалені семпли CC0. Аудіо завантажується лише для прослуховування або додавання.")}</small>
      {!rail && <SoundTarget online />}
    </div>
    <OnlineResults s={s} />
  </>;
}
