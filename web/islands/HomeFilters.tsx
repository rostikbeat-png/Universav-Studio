import { bridge, useStudioSelector } from '../bridge';
import { IconButton } from '../StudioIcon';

const { actions, tr } = bridge;

export function HomeFilters() {
  const hosted = useStudioSelector(snapshot => snapshot.hosted, snapshot => snapshot.hosted);
  const { search, sort } = actions.homeFilters();
  return <div className="shelfFilter">
    <input id="projectSearch" type="search" aria-label={tr("Знайти проєкт")}
      defaultValue={search} placeholder={tr("Знайти проєкт…")}
      onInputCapture={e => actions.searchProjects(e.currentTarget.value)} />
    <select aria-label={tr("Сортувати")} defaultValue={sort}
      onChange={e => actions.sortProjects(e.currentTarget.value)}>
      <option value="updated">{tr("Останні")}</option>
      <option value="name">{tr("Назва")}</option>
      <option value="bpm">BPM</option>
      <option value="tracks">{tr("Доріжки")}</option>
    </select>
    <IconButton name="layers" label={tr("Змінити вигляд")} onClick={actions.switchProjectView} />
    {hosted && <IconButton name="loop" label={tr("Оновити")} onClick={actions.refreshProjects} />}
    <small id="found" />
  </div>;
}
