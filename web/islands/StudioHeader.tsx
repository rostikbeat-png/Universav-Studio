import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = bridge;

function Brand({ home, hosted }: { home: boolean; hosted: boolean }) {
  return <div className="brand">
    {home ? <span className="homeLogo"><StudioIcon name="logo" size={28} /></span> :
      <svg width="37" height="37" viewBox="0 0 40 40" fill="none" stroke="#78e6d3" strokeLinecap="round" strokeWidth="4">
        <path d="M5 10v12a15 15 0 0 0 30 0V10M13 16v6a7 7 0 0 0 14 0V9M20 4v16" />
      </svg>}
    <strong>Universal <span>Studio</span> <small>{home && '0.18 '}{hosted ? 'LOCAL' : 'OFFLINE'}</small></strong>
  </div>;
}

function Navigation({ tab }: { tab: string }) {
  const tabs = [
    ['studio', 'studio', tr("Студія")],
    ['library', 'lib', tr("Звуки")],
    ['reference', 'activity', tr("Аналіз")],
    ['projects', 'folder', tr("Головна")],
  ] as const;
  return <nav>{tabs.map(([page, icon, text]) =>
    <button key={page} className={tab === page ? 'active' : ''} data-nav={page}
      aria-current={tab === page ? 'page' : undefined} onClick={() => actions.navigate(page)}>
      <StudioIcon name={icon} size={16} /><span>{text}</span>
    </button>)}</nav>;
}

export function StudioHeader() {
  const { tab, hosted, language } = actions.headerView();
  const home = tab === 'projects';
  return <>
    <Brand home={home} hosted={hosted} />
    {!home && <Navigation tab={tab} />}
    <div className={home ? 'homeTopActions' : 'flex headActions'}>
      <button type="button" className="language" id="language" aria-label={language.label}
        title={language.label} onClick={actions.toggleLanguage}>{language.text}</button>
      <IconButton name="circle-question-mark" label={tr("Довідка")} extra="helpBtn" onClick={actions.help} />
      {!home && <>
        <button className="ghost importBtn" aria-label={tr("Імпорт")} onClick={actions.importFiles}>
          <StudioIcon name="upload" size={16} /><span>{tr("Імпорт")}</span>
        </button>
        <IconButton name="layers" label={tr("Імпорт стемів")} extra="importBtn" onClick={actions.openStems} />
        <button className="primary" aria-label={tr("Експорт")} onClick={actions.openExport}>
          <StudioIcon name="export" size={16} /><span>{tr("Експорт")}</span>
        </button>
        <IconButton name="spark" label={tr("Продюсер")} extra="miniProducer on" onClick={actions.toggleProducer} />
      </>}
    </div>
  </>;
}
