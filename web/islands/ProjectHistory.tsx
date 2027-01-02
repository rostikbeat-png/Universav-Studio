import { studio, useStudioSelector } from '../studio';

const { actions, tr } = studio;

export function ProjectHistory() {
  const hosted = useStudioSelector(snapshot => snapshot.hosted, snapshot => snapshot.hosted);
  const { name, log, labels } = actions.projectHistory();
  return <details className="hm-history">
    <summary>{tr("Попередні версії:") + ' ' + name}</summary>
    <div className="row">
      {hosted && <button className="primary" onClick={actions.saveProject}>{tr("Зберегти")}</button>}
      <button onClick={actions.projectFile}>{hosted ? tr("Копія JSON") : tr("Зберегти JSON")}</button>
      <button onClick={actions.snapshot}>{tr("Знімок")}</button>
      <button onClick={actions.duplicate}>{tr("Перевірити схожість")}</button>
    </div>
    {hosted && <small>{tr("Історія діє в поточному сеансі редагування. До проєкту додаються лише використані звуки.")}</small>}
    {!hosted && !labels.length && tr("Історія поки порожня")}
    {labels.map((label, index) => <div className="row" key={index}>
      <span className={hosted ? 'grow' : 'grow pre'}>{label}</span>
      <button onClick={() => actions.restoreHistory(index)}>{tr("Відновити")}</button>
    </div>).reverse()}
    <details><summary>{tr("Журнал змін")}</summary><div className="pre">{log}</div></details>
  </details>;
}
