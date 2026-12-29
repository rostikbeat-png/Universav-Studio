import { bridge } from './bridge';

export function LanguageButton() {
  const { label, text } = bridge.actions.headerView().language;
  return <button type="button" className="language" id="language" aria-label={label} title={label}
    onClick={bridge.actions.toggleLanguage}>{text}</button>;
}
