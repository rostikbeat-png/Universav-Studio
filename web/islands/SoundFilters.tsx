import { studio, useStudioSelector } from '../studio';
import { IconButton } from '../StudioIcon';

const { actions, tr } = studio;

export function LibraryHead() {
  return <div className="row spread">
    <h2>{tr("Бібліотека звуків")}</h2>
    <button onClick={actions.importFiles}>{tr("+ Аудіо або ZIP")}</button>
  </div>;
}

export function SoundTarget({ online = false }) {
  const { project, sel } = useStudioSelector(
    snapshot => ({ project: snapshot.project, sel: snapshot.sel }),
    snapshot => `${snapshot.rev}:${snapshot.sel}:${snapshot.project?.id ?? ''}`,
  );
  return <div className="row">
    <label className="flex">{online ? tr("Призначення") : tr("Доріжка")} <select
      aria-label={online ? tr("Трек для звуку") : tr("Ціль для звуку")} defaultValue={sel}
      onChange={e => actions.soundTarget(+e.currentTarget.value)}>
      {project?.tracks.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
    </select></label>
    {online ? <IconButton name="stop" label={tr("Зупинити прослуховування")} onClick={actions.stopSound} />
      : <button className="ghost" onClick={actions.stopSound}>{tr("Стоп")}</button>}
  </div>;
}

export function SoundFilters() {
  const f = actions.soundFilters();
  return <>
    <div className="row">
      <input type="search" className="grow" style={{ minWidth: 'min(170px,100%)' }}
        placeholder={tr("Звук або тег…")} defaultValue={f.query}
        onInput={e => actions.filterSounds('query', e.currentTarget.value)} />
      <select aria-label={tr("Вибір")} defaultValue={f.cat}
        onChange={e => actions.filterSounds('cat', e.currentTarget.value)}>
        <option value="">{tr("Усі категорії")}</option>
        {f.categories.map(c => <option key={c} value={c}>{tr(c)}</option>)}
      </select>
      <select aria-label={tr("Вибір")} defaultValue={f.filterKey}
        onChange={e => actions.filterSounds('filterKey', e.currentTarget.value)}>
        <option value="">{tr("Нота")}</option>
        {f.keys.map(k => <option key={k}>{k}</option>)}
      </select>
      <input type="number" placeholder="BPM" defaultValue={f.filterTempo}
        onInput={e => actions.filterSounds('filterTempo', e.currentTarget.value)} />
      <IconButton name="heart" label={tr("Улюблені")} active={f.favOnly} onClick={actions.toggleFavorites} />
      <button className="ghost" onClick={() => actions.selectMood()}>{tr("Скинути")}</button>
    </div>
    <div className="row"><small>{tr("Луп-набори")}</small>
      {[tr("Темний"), tr("Епічний"), tr("Теплий"), tr("Нічне місто")].map((m, i) =>
        <button key={i} className={f.loopMood === i ? 'suggestion on' : 'suggestion'}
          onClick={() => actions.selectMood(i)}>{m}</button>)}
    </div>
    <SoundTarget />
  </>;
}
