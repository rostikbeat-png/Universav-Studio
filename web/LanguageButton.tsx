import { studio } from './studio';

export function LanguageButton() {
  const { label, text } = studio.actions.headerView().language;
  return <button type="button" className="language" id="language" aria-label={label} title={label}
    onClick={studio.actions.toggleLanguage}>{text}</button>;
}
