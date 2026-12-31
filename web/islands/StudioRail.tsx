import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

type Item = [id: string, icon: Parameters<typeof StudioIcon>[0]['name'], label: string, on: boolean, run: () => void];

// The ring shows how much of today's AI credits is left.
function Avatar({ letter, left }: { letter: string; left: number }) {
  return <svg className="railAvatar" viewBox="0 0 36 36" aria-hidden="true">
    <circle cx="18" cy="18" r="16"/>
    <circle cx="18" cy="18" r="16" className="ring" pathLength="100" strokeDasharray={left * 100 + ' 100'}/>
    <text x="18" y="22.5" textAnchor="middle">{letter}</text>
  </svg>;
}

export function StudioRail() {
  const { page, library, pane, account, language } = actions.railView();
  const items: Item[] = [
    ['library', 'lib', tr("Бібліотека"), page === 'library' || page === 'studio' && library, actions.toggleLibrary],
    ['notes', 'notebook-pen', tr("Нотатки"), false, actions.journal],
    ['lyrics', 'mic', tr("Текст"), pane === 'lyrics', () => actions.toggleDock('lyrics')],
    ['reference', 'activity', tr("Аналіз"), page === 'reference', () => actions.navigate(page === 'reference' ? 'studio' : 'reference')],
    ['mixer', 'sliders-vertical', tr("Мікшер"), pane === 'mix', () => actions.toggleDock('mix')],
    ['mastering', 'wand-sparkles', tr("Зведення і майстер"), false, () => actions.openMixMaster()],
    ['masterFx', 'mix', tr("Ефекти майстра"), pane === 'masterFx', () => actions.toggleDock('masterFx')],
  ];
  const quota = account ? tr("Кредитів ШІ сьогодні: ") + account.remaining + ' / ' + account.daily : '';
  return <nav className="rail" aria-label={tr("Панелі студії")}>
    <div className="railItems">
      {items.map(([id, icon, label, on, run]) =>
        <button key={id} id={id === 'library' ? 'browserToggle' : undefined} data-panel={id}
          className={on ? 'railItem on' : 'railItem'} aria-pressed={on} title={label}
          onClick={() => { actions.closeMenu(); run(); }}>
          <StudioIcon name={icon} size={19}/><span>{label}</span>
        </button>)}
    </div>
    <div className="railItems">
      <button className="railItem helpBtn" title={tr("Довідка")} onClick={() => { actions.closeMenu(); actions.help(); }}>
        <StudioIcon name="circle-question-mark" size={19}/><span>{tr("Довідка")}</span>
      </button>
      {language && <button className="railItem" id="language" title={language.label} aria-label={language.label} onClick={actions.toggleLanguage}>
        <b>{language.text}</b><span>{language.label}</span>
      </button>}
      <button className="railItem" data-nav="projects" title={account ? account.name + ' · ' + quota : tr("Мої проєкти")}
        onClick={() => { actions.closeMenu(); actions.navigate('projects'); }}>
        {account ? <Avatar letter={account.name.slice(0, 1).toUpperCase()} left={account.daily ? account.remaining / account.daily : 0}/>
          : <StudioIcon name="folder" size={19}/>}
        <span>{account ? account.name : tr("Мої проєкти")}{account && <small>{quota}</small>}</span>
      </button>
    </div>
  </nav>;
}
