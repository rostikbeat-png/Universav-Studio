import { keys } from './music-theory.ts';
import { bars } from './project-time.ts';

type ReportSong = import('./project.d.ts').Project;
type ReportLane = import('./project.d.ts').Track;
interface ReportNames {
  t: (uk: string, en: string) => string;
  section: (z: ReportSong['sections'][number]) => string;
  sound: (t: ReportLane) => string;
}
interface ReportChange { title: string; before: string; after: string; detail: string }

// Events that are only in the first or only in the second list. `muted` is reported on its own.
function eventDifference(before: ReportLane['notes'], after: ReportLane['notes']) {
  const counts = new Map<string, number>();
  const each = (list: ReportLane['notes'], step: number) => {
    for (const { muted, ...n } of list) {
      const key = JSON.stringify(n);
      counts.set(key, (counts.get(key) ?? 0) + step);
    }
  };
  each(before, -1);
  each(after, 1);
  let gone = 0, added = 0;
  for (const n of counts.values()) if (n < 0) gone -= n; else added += n;
  const changed = Math.min(gone, added);
  return { added: added - changed, removed: gone - changed, changed };
}

// What an edit really did: compares the project before and after it, not the commands.
export function projectChanges(a: ReportSong, b: ReportSong, { t, section, sound }: ReportNames): ReportChange[] {
  const list: ReportChange[] = [];
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const add = (title: string, before: string | number, after: string | number, detail = '') =>
    list.push({ title, before: String(before), after: String(after), detail });
  const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
  const state = (v: unknown) => v ? t('Увімкнено', 'On') : t('Вимкнено', 'Off');
  const chain = (rack: ReportLane['rack']) => rack.filter(f => f.on).map(f => f.id).join(', ') || '—';
  const order = (x: ReportSong) => `${x.sections.length} · ${bars(x)} ${t('тактів', 'bars')}`;

  if (a.name !== b.name) add(t('Назва проєкту', 'Project name'), a.name, b.name);
  if (a.bpm !== b.bpm) add(t('Темп', 'Tempo'), `${a.bpm} BPM`, `${b.bpm} BPM`);
  if (a.key !== b.key || a.mode !== b.mode) {
    const name = (x: ReportSong) => `${keys[x.key]} ${x.mode === 'major' ? t('мажор', 'major') : t('мінор', 'minor')}`;
    add(t('Тональність проєкту', 'Project key'), name(a), name(b));
  }
  if (a.swing !== b.swing) add(t('Свінг проєкту', 'Project swing'), pct(a.swing || 0), pct(b.swing || 0));
  if (!same(a.sections, b.sections)) add(t('Секції', 'Sections'), order(a), order(b),
    b.sections.slice(0, 24).map(z => `${section(z)} ${z.bars}`).join(' · ') + (b.sections.length > 24 ? ' …' : ''));
  // The keys are bars: words that only moved with their section are not a change.
  const words = (x: ReportSong) => Object.values(x.lyrics).filter(s => s.trim()).sort();
  if (!same(words(a), words(b))) add(t('Секції з текстом', 'Sections with lyrics'), words(a).length, words(b).length);

  function strip(name: string, x: ReportLane | ReportSong['master'], y: ReportLane | ReportSong['master']) {
    if (x.vol !== y.vol) add(`${name} · ${t('Гучність', 'Gain')}`, pct(x.vol), pct(y.vol));
    if ((x.pan ?? 0) !== (y.pan ?? 0)) add(`${name} · ${t('Панорама', 'Pan')}`, pct(x.pan ?? 0), pct(y.pan ?? 0));
    if (!same(x.rack, y.rack)) add(`${name} · ${t('Ефекти', 'Effects')}`, chain(x.rack), chain(y.rack),
      chain(x.rack) === chain(y.rack) ? t('Змінено налаштування.', 'Settings changed.') : '');
    if (!same(x.curves, y.curves)) {
      const points = (z: typeof x) => ([['vol', t('Гучність', 'Gain')], ['pan', t('Панорама', 'Pan')]] as const)
        .flatMap(([k, title]) => z.curves?.[k] ? [`${title}: ${z.curves[k].length}`] : []).join(', ') || '—';
      add(`${name} · ${t('Криві автоматизації', 'Automation curves')}`, points(x), points(y));
    }
  }

  b.tracks.forEach((y, i) => {
    const x = a.tracks[i], name = `${i + 1} · ${y.name}`, notes = y.inst === 'audio' ? t('Аудіокліпи', 'Audio clips') : t('Ноти', 'Notes');
    if (!x) return add(name, '—', t('Нова доріжка', 'New track'), `${sound(y)} · ${notes}: ${y.notes.length}`);
    if (same(x, y)) return;
    const from = list.length;
    if (x.name !== y.name) add(`${t('Назва доріжки', 'Track name')} ${i + 1}`, x.name, y.name);
    const { added, removed, changed } = eventDifference(x.notes, y.notes);
    if (added || removed || changed) add(`${name} · ${notes}`, x.notes.length, y.notes.length, [
      added && `${t('нових', 'new')}: ${added}`, removed && `${t('видалено', 'deleted')}: ${removed}`,
      changed && `${t('змінено або перенесено', 'changed or moved')}: ${changed}`].filter(Boolean).join(', '));
    const silent = (lane: ReportLane) => lane.notes.filter(n => n.muted).length;
    if (silent(x) !== silent(y)) add(`${name} · ${t('Без звуку', 'Silent')}`, silent(x), silent(y), notes);
    if (x.takes.length !== y.takes.length) add(`${name} · ${t('Дублі', 'Takes')}`, x.takes.length, y.takes.length);
    const voice = ({ inst, sample, map, wave, second, cut, detune, attack, release, mix, soundProfile }: ReportLane) =>
      [inst, sample, map, wave, second, cut, detune, attack, release, mix, soundProfile];
    if (!same(voice(x), voice(y))) add(`${name} · ${t('Інструмент', 'Instrument')}`, sound(x), sound(y),
      sound(x) === sound(y) ? t('Змінено налаштування звуку.', 'Sound settings changed.') : '');
    strip(name, x, y);
    if (!!x.mute !== !!y.mute) add(`${name} · Mute`, state(x.mute), state(y.mute));
    if (!!x.solo !== !!y.solo) add(`${name} · Solo`, state(x.solo), state(y.solo));
    if (!same(x.auto, y.auto)) {
      const levels = (lane: ReportLane) => Object.entries(lane.auto).map(([k, v]) => `${+k + 1}: ${pct(v)}`).join(', ') || '—';
      add(`${name} · ${t('Гучність секцій', 'Section volume')}`, levels(x), levels(y));
    }
    if (list.length === from) add(name, '—', t('Змінено', 'Changed'), same(x.regions, y.regions) ? '' : t('Межі кліпів', 'Clip boundaries'));
  });
  a.tracks.slice(b.tracks.length).forEach((x, i) =>
    add(`${b.tracks.length + i + 1} · ${x.name}`, `${x.notes.length}`, t('Доріжку видалено', 'Track deleted')));
  strip(t('Майстер', 'Master'), a.master, b.master);
  return list;
}
