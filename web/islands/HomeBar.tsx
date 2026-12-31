import { studio } from '../studio';
import { LanguageButton } from '../LanguageButton';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;

export function Brand() {
  return <div className="hm-brand"><span><StudioIcon name="logo" size={20} /></span><strong>Universal Studio</strong></div>;
}

// The top line of the projects page.
export function HomeBar() {
  const account = actions.accountName();
  return <>
    <Brand />
    <div className="hm-barTools">
      <LanguageButton />
      <IconButton name="circle-question-mark" label={tr("Довідка")} extra="helpBtn" onClick={actions.help} />
      {account === null ? <small className="hm-offline">{tr("Без акаунта · дані в цьому браузері")}</small>
        : <button id="account" className="hm-account" title={tr("Акаунт")} onClick={actions.openAccount}>
          <span aria-hidden="true">{(account.trim()[0] ?? '·').toUpperCase()}</span><b>{account}</b>
        </button>}
    </div>
  </>;
}
