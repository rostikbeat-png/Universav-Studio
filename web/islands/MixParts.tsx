import type { MixGenre } from '../../src/core/tone-match.ts';
import { mixGenres, toneBandsHz } from '../../src/core/tone-match.ts';
import { studio } from '../studio';

const { actions, tr } = studio;

// Pieces that both the Mix and the Master step use.
export const signed = (v: number, digits = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(digits);

export const genreNames = (): Record<MixGenre, string> => ({
  hiphop: tr("Хіп-хоп і треп"), lofi: 'Lo-fi', pop: tr("Поп"), electronic: tr("Електроніка"),
  rock: tr("Рок"), cinematic: tr("Кіно й ембієнт"),
});

export function GenreSelect({ disabled }: { disabled: boolean }) {
  const names = genreNames();
  return <label>{tr("Жанр")} <select id="mixGenre" value={actions.mixView().genre} disabled={disabled}
    onChange={e => actions.mixGenre(e.currentTarget.value as MixGenre)}>
    {mixGenres.map(genre => <option key={genre} value={genre}>{names[genre]}</option>)}
  </select></label>;
}

const hertz = (v: number) => v < 1000 ? String(v) : v / 1000 + 'k';
export function BandGains({ gains, title }: { gains: number[]; title: string }) {
  return <div className="mm-bands-box">
    <p className="mm-note">{title}</p>
    <ul className="mm-bands">{gains.map((gain, i) =>
      <li key={i}><small>{hertz(toneBandsHz[i])}</small><span className={gain ? 'mm-moved' : undefined}>{signed(gain)}</span></li>)}</ul>
  </div>;
}
