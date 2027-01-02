import { useState } from 'react';
import type { HomeSection, ProjectCard, TrashRow } from '../home';
import { ArrangementMap, type MapLane } from '../ArrangementMap';
import { Menu, type MenuItem } from '../Menu';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { ProjectHistory } from './ProjectHistory';

const { actions, tr } = studio;

function itemsOf(row: ProjectCard, hosted: boolean): MenuItem[] {
  const act = (id: Parameters<typeof actions.projectAction>[1], icon: MenuItem['icon'], text: string, danger = false) =>
    ({ id, icon, text, danger, run: () => void actions.projectAction(row.id, id) });
  const share = (text: string): MenuItem => ({ id: 'share', icon: 'send', text, run: () => void actions.openShare(row.id) });
  const common = [
    act('open', 'studio', tr("Відкрити")),
    act('preview', row.playing ? 'stop' : 'play', row.playing ? tr("Зупинити") : tr("Прослухати")),
  ];
  const copies = [act('copy', 'copy', tr("Зробити копію")), act('json', 'export', tr("Завантажити JSON"))];
  if (row.shared) return [...common, ...copies, share(tr("Доступ")),
    { id: 'leave', icon: 'close', text: tr("Вийти з проєкту"), danger: true, run: () => void actions.leaveProject(row.id) }];
  return [...common, act('rename', 'pen', tr("Перейменувати")), ...copies,
    ...(hosted ? [share(tr("Поділитися"))] : []), act('trash', 'trash', tr("У кошик"), true)];
}

function Card({ row, hosted }: { row: ProjectCard; hosted: boolean }) {
  const play = row.playing ? tr("Зупинити") : tr("Прослухати");
  return <article className={row.current ? 'hm-card current' : 'hm-card'} data-id={row.id}>
    <button className="hm-open" onClick={() => void actions.projectAction(row.id, 'open')}>
      <span className="hm-picture">{row.lanes.some(([, marks]) => marks.includes('1')) ? <ArrangementMap lanes={row.lanes} /> : <small>{tr("Ще немає нот")}</small>}
        {row.heard && <i id="trialLine" />}</span>
      <b className="hm-name">{row.name}</b>
      <span className="hm-facts">{row.key && <i>{row.key}</i>}<i>{row.meter}</i><i>{row.bpm} BPM</i><i>{row.duration}</i></span>
      <small className="hm-date">{row.updated}</small>
    </button>
    <p className="hm-state">
      {row.unsaved && <span className="hm-unsaved">{tr("Не збережено")}</span>}
      {row.current && <span>{tr("У редакторі")}</span>}
      {row.shared && <span>{row.ownerName} · {row.role === 'listener' ? tr("Слухач") : tr("Редактор")}</span>}
      {row.members > 0 && <span>{tr("Доступ має людей:")} {row.members}</span>}
    </p>
    <div className="hm-controls">
      <IconButton name={row.playing ? 'stop' : 'play'} label={play + ' · ' + row.name} active={row.playing}
        onClick={() => void actions.projectAction(row.id, 'preview')} />
      <Menu label={tr("Дії з проєктом") + ' · ' + row.name} items={itemsOf(row, hosted)} />
    </div>
  </article>;
}

// Three ways to begin. On the first visit they are large and have pictures, later they are the first card of the shelf.
function Doors({ sample }: { sample: MapLane[] | null }) {
  const doors = [
    { id: 'templates', icon: 'list-music', title: tr("Почати з біта"), text: tr("Послухайте кілька бітів і відкрийте той, що сподобався"),
      open: actions.showTemplates, picture: sample && <ArrangementMap lanes={sample} /> },
    { id: 'tellProducer', icon: 'sparkles', title: tr("Розказати продюсеру"), text: tr("Опишіть ідею словами, він запропонує варіанти"),
      open: () => void actions.tellProducer(), picture: <span className="hm-bubble">{tr("Темний треп, 140 BPM")}</span> },
    { id: 'newLocal', icon: 'plus', title: tr("Новий проєкт"), text: tr("Почати з порожніх доріжок"),
      open: () => void actions.newProject(), picture: <StudioIcon name="plus" size={30} /> },
  ] as const;
  return <div className={sample ? 'hm-doors hm-first' : 'hm-card hm-doors'}>{doors.map(({ id, icon, title, text, open, picture }) =>
    <button key={id} id={id} className="hm-door" onClick={open}>
      {sample ? <span className="hm-picture">{picture}</span> : <StudioIcon name={icon} size={18} />}
      <b className="hm-name">{title}</b><small>{text}</small>
    </button>)}</div>;
}

function TrashButton({ id, purge }: { id: string; purge: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await actions.trashAction(id, purge);
    setBusy(false);
  };
  return <button data-do={purge ? 'purge' : 'restore'} className={purge ? 'ghost danger' : ''} disabled={busy} onClick={() => void run()}>
    {purge ? tr("Видалити назавжди") : tr("Відновити")}</button>;
}

function Trash({ rows, state, hosted }: { rows: TrashRow[]; state: 'loading' | 'ready' | 'error'; hosted: boolean }) {
  return <section className="hm-trash">
    <small>{hosted ? tr("Проєкти зберігаються у кошику 30 днів. Після відновлення спільний доступ потрібно надати заново.")
      : tr("Офлайн-копії зберігаються до ручного очищення.")}</small>
    {rows.map(row => <div className="hm-trashRow" key={row.id} data-id={row.id}>
      <div className="grow"><b>{row.name}</b>
        <small>{tr("Видалено")} {row.removed}{row.expires && ' · ' + tr("зникне") + ' ' + row.expires}</small></div>
      <TrashButton id={row.id} purge={false} /><TrashButton id={row.id} purge />
    </div>)}
    {!rows.length && <p className="hm-empty" role="status">{state === 'loading' ? tr("Завантажую кошик…")
      : state === 'error' ? tr("Не вдалося відкрити кошик. Повторіть спробу.") : tr("Кошик порожній")}</p>}
  </section>;
}

export function HomePage() {
  const view = actions.homeView(), { section, rows, search } = view;
  const tabs: [HomeSection, string, number | null][] = [['mine', tr("Мої проєкти"), view.mine],
    ...(view.hosted ? [['shared', tr("Спільні зі мною"), view.shared] as [HomeSection, string, number]] : []),
    ['trash', tr("Кошик"), null]];
  return <div className="hm-page">
    <div className="hm-head">
      <h1>{tr("Проєкти")}</h1>
      {view.hasEditor && <button className="homeReturn" onClick={actions.returnToEditor}>
        <StudioIcon name="back" size={16} /><span>{tr("Повернутися до редактора")}</span></button>}
      <button onClick={actions.importFiles}><StudioIcon name="upload" size={16} /><span>{tr("Імпорт")}</span></button>
      <button onClick={actions.openStems}><StudioIcon name="layers" size={16} /><span>{tr("Стеми")}</span></button>
    </div>
    <div className="hm-filter">
      <nav aria-label={tr("Розділи проєктів")}>{tabs.map(([id, text, count]) =>
        <button key={id} data-section={id} className={section === id ? 'on' : ''} aria-current={section === id ? 'page' : undefined}
          onClick={() => void actions.showSection(id)}>{text}{count !== null && <small>{count}</small>}</button>)}</nav>
      <input id="projectSearch" type="search" aria-label={tr("Знайти проєкт")} placeholder={tr("Знайти проєкт…")}
        defaultValue={search} onInputCapture={e => actions.searchProjects(e.currentTarget.value)} />
      {section !== 'trash' && <>
        <select id="projectSort" aria-label={tr("Сортувати")} value={view.sort} onChange={e => actions.sortProjects(e.currentTarget.value)}>
          <option value="updated">{tr("Останні")}</option>
          <option value="name">{tr("Назва")}</option>
          <option value="bpm">BPM</option>
          <option value="tracks">{tr("Доріжки")}</option>
        </select>
        <IconButton name={view.compact ? 'panels-top-left' : 'list-collapse'} label={view.compact ? tr("Показати картками") : tr("Показати списком")}
          onClick={actions.switchProjectView} />
      </>}
      {view.hosted && <IconButton name="loop" label={tr("Оновити")} onClick={() => void actions.refreshProjects()} />}
    </div>
    {view.pending.map(project => <div key={project.id} className="hm-notice">
      <b className="grow">{tr("Не збережено ·")} {project.name}</b>
      <button onClick={() => actions.rescueProject(project.id, false)}>{tr("Резервна копія JSON")}</button>
      <button className="ghost danger" onClick={() => actions.rescueProject(project.id, true)}>{tr("Відкинути зміни")}</button>
    </div>)}
    {view.listState === 'error' && <p className="hm-notice" role="alert">
      {tr("Не вдалося оновити список. Попередні дані збережено. Натисни Оновити.")}</p>}
    {section === 'trash' ? <Trash rows={view.trash} state={view.trashState} hosted={view.hosted} />
      : <div id="shelf" className={view.compact ? 'hm-shelf hm-rows' : 'hm-shelf'} aria-busy={view.listState === 'loading'}>
        {section === 'mine' && <Doors sample={view.sample} />}
        {rows.map(row => <Card key={row.id} row={row} hosted={view.hosted} />)}
      </div>}
    {section !== 'trash' && !rows.length && (search.trim() ? <p className="hm-empty">{tr("Нічого не знайдено")}</p>
      : section === 'shared' && <p className="hm-empty">{tr("Тут з’являться проєкти, до яких вам дали доступ за вашою адресою.")}</p>)}
    {view.hasEditor && <ProjectHistory />}
    {!view.hosted && <>
      <small>{tr("Дані зберігаються у браузері на цьому пристрої. Для переносу проєкту чи резервної копії використовуйте JSON.")}</small>
      {/* checkStorage() in io.js also writes this text, so React must not own it. */}
      <small id="storageNote" ref={node => { if (node) node.textContent = view.storage; }} />
    </>}
  </div>;
}
