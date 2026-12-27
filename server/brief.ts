import { originalGenres,originalParts,originalFocus } from '../src/mix-plan.mjs';

// Positive vocabulary for original briefs. No titles, artist fields or free-form references.
const words = new Set([...originalGenres,...originalParts,...originalFocus,
  `original new instrumental beat track song make create a an the with and in at for to
  soft warm bright dark dreamy energetic calm slow fast heavy deep light dance upbeat
  mellow atmospheric punchy minimal chill piano strings synth pads guitar electronic
  low medium high energy focus major minor bpm bars tempo key build drop
  темний треп дрил фонк рейдж бум беп лоу фай поп хіт кінострунні хаус днб техно рок афро денсхол ембієнт
  створи зроби новий оригінальний трек біт інструментал з і та у в на темп тактів такти
  теплий спокійний енергійний легкий мажор мінор вступ середина фінал низька середня висока енергія
  барабани бас акорди мелодія атмосфера перкусія синтезатор гітара піаніно струнні`].join(' ').split(/[\s-]+/));

export function safeBrief(prompt: string, original: boolean): boolean {
  const s = prompt.normalize('NFKC').toLowerCase();
  if (!original) {
    const copying = /recreat|reconstruct|reproduc|remake|copy|imitat|replicat|sound like|style of|cover of|відтвор|повтори|скопію|іміту|у стилі|в стилі|воссозда|повторить|скопиру/;
    const pitches = /\b(?:[a-g][#♯♭b]?\d?[\s,;-]+){2}[a-g][#♯♭b]?\d?\b/u;
    return !copying.test(s) && !pitches.test(s);
  }
  const tokens=s.split(/[\s,;.!-]+/).filter(Boolean);
  let keys=0,numbers=0;
  return tokens.length>0 && tokens.every(t=>{
    if (/^[a-g]#?$/.test(t) && t!=='a') return ++keys<=1;
    if (/^\d{2,3}$/.test(t)) return ++numbers<=2 && +t<=180;
    return words.has(t);
  });
}
