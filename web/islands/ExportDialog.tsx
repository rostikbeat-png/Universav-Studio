import { bridge, useStudioSelector } from '../bridge';

export function ExportDialog() {
  const project = useStudioSelector(snapshot => snapshot.project, snapshot => snapshot.rev);
  if (!project) return null;
  const { actions, tr } = bridge;
  const empty = project.tracks.filter(track => !track.notes.length).map(track => track.name);

  return (
    <>
      <div className="row">
        <button className="primary" onClick={() => actions.renderFile(-1)}>{tr("Мікс WAV")}</button>
        <button onClick={actions.stems}>{tr("Усі стеми ZIP")}</button>
        <button onClick={() => actions.midi()}>MIDI</button>
        <button onClick={actions.projectFile}>{tr("Проєкт JSON")}</button>
      </div>
      <div className="row">
        <button onClick={() => actions.renderFile(-1, true)}>{tr("Перевірити мікс")}</button>
        <label>WAV · 48 kHz · Stereo <select id="wavBits" defaultValue="24">
          <option value="16">16-bit PCM</option>
          <option value="24">24-bit PCM</option>
          <option value="32">32-bit Float</option>
        </select></label>
      </div>
      <div id="qc" className="pre" />
      <p>{tr("Порожні доріжки ·") + " " + (empty.join(", ") || tr("немає"))}</p>
      {project.tracks.map((track, index) => track.notes.length > 0 && (
        <div className="row" key={index}>
          <span className="grow">{track.name}</span>
          {track.inst !== "audio" && <button onClick={() => actions.midi(index)}>MIDI</button>}
          <button onClick={() => actions.renderFile(index)}>WAV</button>
        </div>
      ))}
      <details>
        <summary>{tr("Автори й джерела")}</summary>
        <div className="small pre">{actions.credits()}</div>
      </details>
      <button onClick={actions.saveCredits}>{tr("Зберегти список авторів")}</button>
      <small>{tr("Експорт WAV по доріжках без окремої стадії мастерингу. Сума може відрізнятися від міксу.")}</small>
    </>
  );
}
