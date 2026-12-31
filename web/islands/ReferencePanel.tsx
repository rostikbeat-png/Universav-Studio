import { studio, useStudioSelector } from '../studio';

export function ReferencePanel() {
  const result = useStudioSelector(
    snapshot => snapshot.analysisResult,
    snapshot => snapshot.analysisResult,
  );
  const { actions, tr } = studio;

  return (
    <>
      <h2>{tr("Аналіз референсу")}</h2>
      <div className="card v">
        <label>{tr("Обрати WAV / MP3")} <input type="file" accept="audio/*"
          onChange={event => actions.analyzeFile(event.currentTarget)} /></label>
        <p className="mutedText">
          {tr("Локальна оцінка перших 150 секунд за атаками, частотами нот і змінами гучності. Для стабільного 4/4. Можливі подвійний або половинний темп, плутанина паралельних тональностей і неточні межі.")}
        </p>
        <div id="reading" />
      </div>
      {result && (
        <div className="card v">
          <h3>{result.name} · ≈ {result.bpm} BPM · {actions.tonality(result)}</h3>
          <b>{tr("Ймовірні акорди за тактами")}</b>
          <p>{result.chords.join(" / ")}</p>
          <b>{tr("Межі за енергією · номер такту")}</b>
          <p>{result.sections.map(section => section.bar + " · " + tr(section.level)).join(", ")}</p>
          <button onClick={() => actions.applyReference(result)}>
            {tr("Застосувати темп і тональність")}
          </button>
          {result.bands && <>
            <button onClick={() => actions.matchReference(result)}>{tr("Наблизити тембр міксу до референсу")}</button>
            <p className="mutedText">{tr("Порівнює середню гучність восьми смуг і налаштовує еквалайзер майстра, до 6 дБ на смугу. Аранжування й динаміку не змінює.")}</p>
          </>}
        </div>
      )}
    </>
  );
}
