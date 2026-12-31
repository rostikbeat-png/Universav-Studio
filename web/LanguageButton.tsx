import { studio } from './studio';

export function LanguageButton() {
  const language = studio.actions.headerView().language;
  if (!language) return null;
  const { label, text } = language;
  return <button type="button" className="language" id="language" aria-label={label} title={label}
    onClick={studio.actions.toggleLanguage}>{text}</button>;
}
